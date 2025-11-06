"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { AlertCircle, Loader2, Wifi, WifiOff, Trophy } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { saveWorkoutSession, calculateCaloriesBurned, calculateFormScore } from "@/lib/workout-data-service";
import { toast } from "sonner";
import { auth } from "@/firebase-config";

export default function LivePushup() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const processedImgRef = useRef<HTMLImageElement | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const analysisInterval = useRef<NodeJS.Timeout | null>(null);
  const reconnectAttempts = useRef(0);
  const keepaliveRef = useRef<NodeJS.Timeout | null>(null);

  const [permissionGranted, setPermissionGranted] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [connection, setConnection] = useState<"connecting" | "connected" | "error" | "closed">("closed");
  const [isRetrying, setIsRetrying] = useState(false);
  const [errorDetails, setErrorDetails] = useState<string>("");

  const [pushupCount, setPushupCount] = useState(0);
  const [correctReps, setCorrectReps] = useState(0);
  const [incorrectReps, setIncorrectReps] = useState(0);
  const [feedback, setFeedback] = useState<string[]>([]);
  const [currentForm, setCurrentForm] = useState("Fix Form");

  const sessionStartTime = useRef<Date | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [isSaving, setIsSaving] = useState(false);

  // Use your deployed Render WebSocket endpoint
  const WEBSOCKET_URL = "wss://new-pushups-analyzer-api.onrender.com/ws/live_pushup";
  const MAX_RECONNECT = 3;

  const pushFeedback = (msg: string) => setFeedback((p) => [...p.slice(-5), msg]);

  const connectWebSocket = (isRetry = false) => {
    try {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }

      setConnection("connecting");
      setErrorDetails("");
      setIsRetrying(isRetry);

      pushFeedback(isRetry ? `🔄 Reconnecting... (${reconnectAttempts.current}/${MAX_RECONNECT})` : "🔌 Connecting to analysis server...");

      // Quick health-check before opening the WebSocket. This gives a clearer error
      // when the server is down/sleeping (Render free-tier) or unreachable.
      const healthUrl = WEBSOCKET_URL.replace(/^wss?:/, 'https:').replace(/\/ws\/.*$/, '/') + 'health';
      const controller = new AbortController();
      const healthTimeout = setTimeout(() => controller.abort(), 15000);

      // declare ws in the outer scope so TypeScript sees it in this block
      let ws: WebSocket;

      const openWebSocket = () => {
        try {
          ws = new WebSocket(WEBSOCKET_URL);
          ws.binaryType = 'blob';
          wsRef.current = ws;

          const timeout = setTimeout(() => {
            if (ws.readyState === WebSocket.CONNECTING) {
              ws.close();
              handleConnectionError('Connection timeout. Server may be sleeping or unreachable.');
            }
          }, 30000);

          ws.onopen = () => {
            clearTimeout(timeout);
            setConnection('connected');
            reconnectAttempts.current = 0;
            setIsRetrying(false);
            pushFeedback('✅ Connected to analysis server');
            startCamera();

            // start keepalive pings every 20s to help proxies keep the socket alive
            if (keepaliveRef.current) clearInterval(keepaliveRef.current as any);
            keepaliveRef.current = setInterval(() => {
              try {
                if (ws && ws.readyState === WebSocket.OPEN) {
                  ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
                }
              } catch (e) {
                console.debug('Keepalive send failed', e);
              }
            }, 20000) as unknown as NodeJS.Timeout;
          };

          ws.onmessage = (evt: MessageEvent) => {
            if (evt.data instanceof Blob) {
              const url = URL.createObjectURL(evt.data);
              if (processedImgRef.current) {
                processedImgRef.current.onload = () => URL.revokeObjectURL(url);
                processedImgRef.current.src = url;
              }
              return;
            }

            try {
              const data = JSON.parse(evt.data as string);
              // Debug: log incoming payload keys so we can map server fields reliably
              console.debug('WS incoming JSON:', data);
              if (data && typeof data === 'object') {
                const keys = Object.keys(data).slice(0, 6).join(', ');
                pushFeedback(`Received data keys: ${keys}`);
              }

              if (data.feedback) pushFeedback(data.feedback);

              // parse numeric fields robustly (server may send numbers as strings)
              const parseNum = (v: any) => {
                if (v === undefined || v === null) return undefined;
                const n = Number(v);
                return Number.isFinite(n) ? n : undefined;
              };

              const totalCount = parseNum(data.count) ?? parseNum(data.total_reps) ?? parseNum(data.totalReps) ?? parseNum(data.rep_count);
              if (typeof totalCount === 'number') setPushupCount(totalCount);

              const correct = parseNum(data.correct_reps) ?? parseNum(data.correctReps) ?? parseNum(data.correct);
              const incorrect = parseNum(data.incorrect_reps) ?? parseNum(data.incorrectReps) ?? parseNum(data.incorrect);
              if (typeof correct === 'number') setCorrectReps(correct);
              if (typeof incorrect === 'number') setIncorrectReps(incorrect);

              if (data.form !== undefined) {
                const formVal = typeof data.form === 'number' ? (data.form === 1 ? 'Good' : 'Fix Form') : String(data.form);
                setCurrentForm(formVal);
              }
            } catch (e) {
              if (typeof evt.data === 'string') pushFeedback(evt.data as string);
              console.debug('WS non-JSON message:', evt.data);
            }
          };

          ws.onclose = (ev: CloseEvent) => {
            clearTimeout(timeout);
            setConnection('closed');
            const abnormal = !ev.wasClean;
            const reason = ev.reason || '';
            pushFeedback(abnormal ? `⚠️ Connection lost (code ${ev.code})` : `Connection closed${reason ? ': ' + reason : ''}`);
            console.warn('WebSocket closed', { code: ev.code, reason: ev.reason, wasClean: ev.wasClean });
            if (keepaliveRef.current) { clearInterval(keepaliveRef.current as any); keepaliveRef.current = null; }

            if (analyzing && abnormal && reconnectAttempts.current < MAX_RECONNECT) {
              reconnectAttempts.current++;
              setTimeout(() => connectWebSocket(true), Math.min(1000 * 2 ** reconnectAttempts.current, 8000));
            } else {
              setAnalyzing(false);
              if (analysisInterval.current) { clearInterval(analysisInterval.current); analysisInterval.current = null; }
            }
          };

          ws.onerror = (errEvent: Event) => {
            clearTimeout(timeout);
            console.error('WebSocket error event:', errEvent);
            handleConnectionError('WebSocket error occurred. Check server logs or that the server supports WSS and the certificate is valid.');
          };
        } catch (err) {
          console.error('openWebSocket error', err);
          handleConnectionError(String(err));
        }
      };

      fetch(healthUrl, { method: 'GET', signal: controller.signal })
        .then((resp) => {
          clearTimeout(healthTimeout);
          if (!resp.ok) throw new Error(`Health check failed: ${resp.status}`);
          openWebSocket();
        })
        .catch((fetchErr) => {
          clearTimeout(healthTimeout);
          console.warn('Health check failed or timed out; attempting WS open anyway', fetchErr);
          pushFeedback('⚠️ Health check inconclusive — attempting WebSocket open anyway');
          openWebSocket();
        });
      return; // early return because fetch branch opened ws asynchronously
      ws.binaryType = "blob";
      wsRef.current = ws;

      const timeout = setTimeout(() => {
        if (ws.readyState === WebSocket.CONNECTING) {
          ws.close();
          handleConnectionError("Connection timeout. Server may be sleeping or unreachable.");
        }
      }, 30000);

      ws.onopen = () => {
        clearTimeout(timeout);
        setConnection("connected");
        reconnectAttempts.current = 0;
        setIsRetrying(false);
        pushFeedback("✅ Connected to analysis server");
        startCamera();
      };

      ws.onmessage = (evt) => {
        if (evt.data instanceof Blob) {
          const url = URL.createObjectURL(evt.data);
          if (processedImgRef.current) {
            processedImgRef.current.onload = () => URL.revokeObjectURL(url);
            processedImgRef.current.src = url;
          }
          return;
        }

        try {
          const data = JSON.parse(evt.data);
          if (data.feedback) pushFeedback(data.feedback);
          if (typeof data.count === "number") setPushupCount(data.count);
          if (typeof data.correct_reps === "number") setCorrectReps(data.correct_reps);
          if (typeof data.incorrect_reps === "number") setIncorrectReps(data.incorrect_reps);
          if (data.form !== undefined) {
            // server may send form as number (0/1) or string; coerce to a readable string
            const formVal = typeof data.form === 'number' ? (data.form === 1 ? 'Good' : 'Fix Form') : String(data.form);
            setCurrentForm(formVal);
          }
        } catch (e) {
          if (typeof evt.data === "string") pushFeedback(evt.data);
        }
      };

      ws.onclose = (ev) => {
        clearTimeout(timeout);
        setConnection("closed");
        const abnormal = !ev.wasClean;
        pushFeedback(abnormal ? `⚠️ Connection lost (code ${ev.code})` : "Connection closed");
        if (analyzing && abnormal && reconnectAttempts.current < MAX_RECONNECT) {
          reconnectAttempts.current++;
          setTimeout(() => connectWebSocket(true), Math.min(1000 * 2 ** reconnectAttempts.current, 8000));
        } else {
          setAnalyzing(false);
          if (analysisInterval.current) { clearInterval(analysisInterval.current); analysisInterval.current = null; }
        }
      };

      ws.onerror = (err) => {
        clearTimeout(timeout);
        handleConnectionError("WebSocket error occurred. See console for details.");
        console.error("WebSocket error:", err);
      };
    } catch (err) {
      handleConnectionError(String(err));
    }
  };

  const handleConnectionError = (msg: string) => {
    setConnection("error");
    setErrorDetails(msg);
    pushFeedback(`❌ ${msg}`);
  };

  const startCamera = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
        audio: false,
      });
      if (!videoRef.current) return;
      videoRef.current.srcObject = stream;
      await videoRef.current.play();
      setPermissionGranted(true);
      setAnalyzing(true);

      if (canvasRef.current && videoRef.current) {
        canvasRef.current.width = videoRef.current.videoWidth || 640;
        canvasRef.current.height = videoRef.current.videoHeight || 480;
      }

      pushFeedback("📹 Camera active. Begin your pushups!");
    } catch (err) {
      console.error("Camera error:", err);
      pushFeedback("❌ Camera access denied");
      setConnection("error");
      setErrorDetails("Camera access denied. Please enable camera permissions.");
    }
  };

  const stopCamera = () => {
    try {
      if (videoRef.current?.srcObject) {
        (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
        videoRef.current.srcObject = null;
      }
      setPermissionGranted(false);
    } catch (e) {
      console.error("stopCamera error:", e);
    }
  };

  const captureAndSend = () => {
    if (!analyzing || connection !== "connected") return;
    if (!videoRef.current || !canvasRef.current) return;
    try {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => {
        if (blob && wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
          wsRef.current.send(blob);
        }
      }, "image/jpeg", 0.8);
    } catch (e) {
      console.error("capture error:", e);
    }
  };

  useEffect(() => {
    if (analyzing && connection === "connected") {
      analysisInterval.current = setInterval(captureAndSend, 100);
    } else {
      if (analysisInterval.current) { clearInterval(analysisInterval.current); analysisInterval.current = null; }
    }
    return () => { if (analysisInterval.current) clearInterval(analysisInterval.current); };
  }, [analyzing, connection]);

  useEffect(() => {
    return () => {
      if (wsRef.current) wsRef.current.close();
      stopCamera();
      if (analysisInterval.current) clearInterval(analysisInterval.current);
      if (keepaliveRef.current) { clearInterval(keepaliveRef.current as any); keepaliveRef.current = null; }
    };
  }, []);

  const startWorkout = () => {
    setFeedback(["📋 Initializing session..."]);
    setPushupCount(0);
    setCorrectReps(0);
    setIncorrectReps(0);
    setCurrentForm("Fix Form");
    reconnectAttempts.current = 0;
    sessionStartTime.current = new Date();
    connectWebSocket(false);
  };

  const endWorkout = async () => {
    setAnalyzing(false);
    if (analysisInterval.current) { clearInterval(analysisInterval.current); analysisInterval.current = null; }
    if (wsRef.current) { wsRef.current.close(); wsRef.current = null; }
    stopCamera();
    setConnection("closed");
    if (sessionStartTime.current && pushupCount > 0) {
      setShowSummary(true);
    } else {
      pushFeedback("✅ Session ended.");
    }
  };

  const saveWorkoutData = async () => {
    if (!sessionStartTime.current) return;
    const user = auth.currentUser;
    if (!user) {
      toast.error("You must be logged in to save workout data");
      router.push("/login");
      return;
    }

    setIsSaving(true);
    try {
      const sessionEnd = new Date();
      const duration = Math.round((sessionEnd.getTime() - sessionStartTime.current.getTime()) / 1000);
  const totalReps = Math.max(Math.floor(pushupCount), correctReps + incorrectReps);
      const caloriesBurned = calculateCaloriesBurned('pushup', totalReps, duration);
      const formScore = calculateFormScore(correctReps, incorrectReps);

      await saveWorkoutSession({
        workoutType: 'pushup',
        date: sessionStartTime.current,
        duration,
        totalReps,
        correctReps,
        incorrectReps,
        caloriesBurned,
        averageFormScore: formScore,
        notes: `Session saved with ${formScore}% form accuracy`,
      });

      toast.success("Workout saved");
      setShowSummary(false);
      setTimeout(() => router.push("/profile"), 800);
    } catch (err) {
      console.error("save error:", err);
      toast.error("Failed to save workout. Try again.");
    } finally {
      setIsSaving(false);
    }
  };

  const sessionDuration = sessionStartTime.current
    ? Math.round((Date.now() - sessionStartTime.current.getTime()) / 1000)
    : 0;

  // Ensure we always treat currentForm as a string when checking
  const isGoodForm = String(currentForm).includes("Good");

  return (
    <div className="container mx-auto p-4 max-w-7xl">
      <Card className="border-primary/20 border-2">
        <CardHeader>
          <CardTitle className="text-3xl font-bold text-center">Live Pushup Analyzer</CardTitle>
          <p className="text-center text-muted-foreground">Real-time rep counting & form feedback</p>
        </CardHeader>

        <CardContent className="space-y-6">
          {(connection === "connecting" || isRetrying) && (
            <Alert>
              <Loader2 className="h-4 w-4 animate-spin" />
              <AlertDescription>
                {isRetrying ? `Reconnecting... (${reconnectAttempts.current}/${MAX_RECONNECT})` : "Connecting to server... this may take 30-60s on first start."}
              </AlertDescription>
            </Alert>
          )}

          {connection === "error" && !isRetrying && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription className="whitespace-pre-line">{errorDetails || "Connection error"}</AlertDescription>
            </Alert>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border-2 border-blue-500">
              <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover" />
              <canvas ref={canvasRef} className="hidden" />
              {!permissionGranted && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/50 text-white">
                  <div className="text-center">
                    <div className="animate-pulse text-4xl mb-2">📹</div>
                    <p>Waiting for camera...</p>
                  </div>
                </div>
              )}
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 p-4 text-white text-center font-semibold flex items-center justify-center gap-2">
                {connection === "connected" ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />} Your Webcam
              </div>
            </div>

            <div className="relative aspect-video bg-gray-900 rounded-lg overflow-hidden border-2 border-green-500">
              <img ref={processedImgRef} className="w-full h-full object-cover" alt="Processed feed" />
              {connection === "connecting" && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/70 text-white">
                  <div className="text-center">
                    <Loader2 className="h-10 w-10 animate-spin mx-auto mb-2" />
                    <p>Connecting...</p>
                  </div>
                </div>
              )}
              <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/80 p-4 text-white text-center font-semibold">Processed API Feed</div>
            </div>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="bg-green-100 dark:bg-green-900/30 p-6 rounded-lg text-center border-2 border-green-500">
              <div className="text-5xl font-bold text-green-600">{Math.floor(pushupCount)}</div>
              <div className="text-sm text-muted-foreground mt-2">Total Reps</div>
            </div>

            <div className="bg-blue-100 dark:bg-blue-900/30 p-6 rounded-lg text-center border-2 border-blue-500">
              <div className="text-5xl font-bold text-blue-600">{correctReps}</div>
              <div className="text-sm text-muted-foreground mt-2">Correct</div>
            </div>

            <div className="bg-red-100 dark:bg-red-900/30 p-6 rounded-lg text-center border-2 border-red-500">
              <div className="text-5xl font-bold text-red-600">{incorrectReps}</div>
              <div className="text-sm text-muted-foreground mt-2">Incorrect</div>
            </div>
            
            <div className={`p-6 rounded-lg text-center border-2 ${isGoodForm ? "bg-green-100 dark:bg-green-900/30 border-green-500" : "bg-yellow-100 dark:bg-yellow-900/30 border-yellow-500"}`}>
              <div className={`text-2xl font-bold ${isGoodForm ? "text-green-600 dark:text-green-400" : "text-yellow-600 dark:text-yellow-400"}`}>
                {currentForm}
              </div>
              <div className="text-sm text-muted-foreground mt-2">Status</div>
            </div>
          </div>

          <div className="bg-gray-100 dark:bg-gray-800 rounded-lg p-4 max-h-48 overflow-y-auto border-2">
            <h3 className="font-semibold mb-2 text-sm text-muted-foreground flex items-center">📋 Feedback Log:</h3>
            <div className="space-y-1">{feedback.map((m, i) => (<div key={i} className="text-sm p-2 rounded bg-muted">{m}</div>))}</div>
          </div>

          <div className="flex gap-4 justify-center flex-wrap">
            {!permissionGranted ? (
              <Button size="lg" onClick={startWorkout} disabled={connection === "connecting" || isRetrying} className="bg-green-600 hover:bg-green-700 px-8 py-6 text-lg font-semibold">
                {connection === "connecting" || isRetrying ? (<><Loader2 className="mr-2 h-5 w-5 animate-spin" />{isRetrying ? "Reconnecting..." : "Connecting..."}</>) : (<>🚀 Start Pushup Session</>)}
              </Button>
            ) : (
              <Button variant="destructive" size="lg" onClick={endWorkout} className="px-8 py-6 text-lg font-semibold">⏹️ End Session</Button>
            )}

            <Button variant="outline" size="lg" onClick={() => router.push("/workouts")} className="px-8 py-6 text-lg font-semibold">⬅️ Back to Workouts</Button>
          </div>

          {!permissionGranted && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                <strong>Tips for best results:</strong>
                <ul className="list-disc list-inside mt-2 space-y-1 text-sm">
                  <li>Position yourself in side view so full body is visible</li>
                  <li>Ensure good lighting</li>
                  <li>First connection may take 30-60 seconds (free tier)</li>
                  <li>Keep your body aligned during pushups</li>
                </ul>
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      <Dialog open={showSummary} onOpenChange={setShowSummary}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Trophy className="h-6 w-6 text-yellow-500" />Workout Complete!</DialogTitle>
            <DialogDescription>Save your session to your profile</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="text-center p-4 bg-green-50 rounded-lg">
                <div className="text-3xl font-bold text-green-600">{Math.floor(pushupCount)}</div>
                <div className="text-sm text-muted-foreground">Total Reps</div>
              </div>
              <div className="text-center p-4 bg-blue-50 rounded-lg">
                <div className="text-3xl font-bold text-blue-600">{Math.round(sessionDuration / 60)}</div>
                <div className="text-sm text-muted-foreground">Minutes</div>
              </div>
              <div className="text-center p-4 bg-purple-50 rounded-lg">
                <div className="text-3xl font-bold text-purple-600">{calculateCaloriesBurned("pushup", Math.floor(pushupCount), sessionDuration)}</div>
                <div className="text-sm text-muted-foreground">Calories</div>
              </div>
              <div className="text-center p-4 bg-yellow-50 rounded-lg">
                <div className="text-3xl font-bold text-yellow-600">{calculateFormScore(correctReps, incorrectReps)}%</div>
                <div className="text-sm text-muted-foreground">Form Score</div>
              </div>
            </div>
          </div>

          <DialogFooter className="flex-col sm:flex-row gap-2">
            <Button variant="outline" onClick={() => { setShowSummary(false); router.push("/workouts"); }} className="w-full sm:w-auto">Don't Save</Button>
            <Button onClick={saveWorkoutData} disabled={isSaving} className="w-full sm:w-auto">
              {isSaving ? (<><Loader2 className="mr-2 h-4 w-4 animate-spin" />Saving...</>) : ("Save Workout")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}