"use client";

import React, { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/firebase-config";
import type { PerRepDetail } from "@/lib/workout-data-service";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
  BarChart,
  Bar,
  Legend,
} from "recharts";

interface Props {
  sessionId: string;
}

export default function SquatReport({ sessionId }: Props) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<any>(null);

  useEffect(() => {
    if (!sessionId) return;
    setLoading(true);
    const fetchSession = async () => {
      try {
        const ref = doc(db, "workouts", sessionId);
        const snap = await getDoc(ref);
        if (!snap.exists()) {
          setError("Session not found");
          setLoading(false);
          return;
        }
        const d: any = snap.data();
        // Ensure perRepDetails array
        d.perRepDetails = (d.perRepDetails || []).map((r: any, idx: number) => ({
          repNumber: r.repNumber ?? idx + 1,
          duration: r.duration ?? 0,
          angles: r.angles || {},
          mistakes: r.mistakes || [],
        })) as PerRepDetail[];
        setData(d);
        setLoading(false);
      } catch (err: any) {
        setError(String(err));
        setLoading(false);
      }
    };
    fetchSession();
  }, [sessionId]);

  if (loading) return <div>Loading report...</div>;
  if (error) return <div className="text-red-600">{error}</div>;
  if (!data) return <div>No data</div>;

  const reps: any[] = data.perRepDetails || [];

  // Prepare chart data
  const kneeAngleSeries = reps.map((r: any) => ({ name: `Rep ${r.repNumber}`, knee: r.angles?.knee ?? null, duration: r.duration }));
  const mistakesSeries = reps.map((r: any) => ({ name: `Rep ${r.repNumber}`, mistakes: (r.mistakes || []).length }));
  const durationSeries = reps.map((r: any) => ({ name: `Rep ${r.repNumber}`, duration: r.duration }));

  return (
    <div className="space-y-6">
      <section className="p-4 bg-white rounded shadow">
        <h2 className="text-lg font-semibold">Squat Analysis Summary</h2>
        <div className="mt-3 grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm text-gray-500">Date</div>
            <div>{data.date?.toDate ? new Date(data.date.toDate()).toLocaleString() : String(data.date)}</div>
          </div>
          <div>
            <div className="text-sm text-gray-500">Duration</div>
            <div>{Math.round((data.duration || 0))}s</div>
          </div>
          <div>
            <div className="text-sm text-gray-500">Total Reps</div>
            <div>{data.totalReps ?? 0}</div>
          </div>
          <div>
            <div className="text-sm text-gray-500">Form Score</div>
            <div>{data.averageFormScore ?? 0}%</div>
          </div>
        </div>
      </section>

      <section className="p-4 bg-white rounded shadow">
        <h3 className="font-medium">Knee Angle per Rep</h3>
        <div style={{ width: "100%", height: 240 }}>
          <ResponsiveContainer>
            <LineChart data={kneeAngleSeries}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Legend />
              <Line type="monotone" dataKey="knee" stroke="#8884d8" dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </section>

      <section className="p-4 bg-white rounded shadow">
        <h3 className="font-medium">Mistakes per Rep</h3>
        <div style={{ width: "100%", height: 200 }}>
          <ResponsiveContainer>
            <BarChart data={mistakesSeries}>
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis dataKey="name" />
              <YAxis />
              <Tooltip />
              <Bar dataKey="mistakes" fill="#ff7b7b" />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="mt-4">
          <h4 className="font-semibold">Mistakes Detail</h4>
          {reps.length === 0 && <div className="text-sm text-gray-500">No per-rep data recorded.</div>}
          {reps.map((r: any) => (
            <div key={r.repNumber} className="mt-2 p-2 border rounded">
              <div className="text-sm font-medium">Rep {r.repNumber} — {Math.round(r.duration * 100) / 100}s</div>
              <div className="text-xs text-gray-600">Knee: {r.angles?.knee ?? '—'}°, Hip: {r.angles?.hip ?? '—'}°</div>
              <div className="mt-1">
                {(r.mistakes || []).length === 0 ? (
                  <div className="text-sm text-green-600">Good rep</div>
                ) : (
                  <ul className="list-disc ml-5 text-sm text-red-600">
                    {r.mistakes.map((m: string, i: number) => <li key={i}>{m}</li>)}
                  </ul>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
