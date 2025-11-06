import { auth, db } from "@/firebase-config";
import { collection, addDoc, doc, updateDoc, Timestamp, query, where, orderBy, limit, getDocs } from "firebase/firestore";

export interface WorkoutSession {
  userId: string;
  workoutType: 'pushup' | 'squat';
  date: Date;
  duration: number; // in seconds
  totalReps: number;
  correctReps: number;
  incorrectReps: number;
  caloriesBurned: number;
  averageFormScore: number;
  notes?: string;
  perRepDetails?: PerRepDetail[];
}

export interface PerRepDetail {
  repNumber: number;
  duration: number; // seconds for that rep
  angles?: {
    knee?: number; // degrees
    hip?: number; // degrees
    back?: number; // degrees
  };
  mistakes?: string[];
}

export interface WorkoutStats {
  totalWorkouts: number;
  totalReps: number;
  totalDuration: number;
  totalCalories: number;
  correctPostures: number;
  incorrectPostures: number;
  lastWorkout: Date | null;
  lastSessionCalories?: number;
  lastSessionCorrectPostures?: number;
}

/**
 * Save a completed workout session to Firestore
 */
export const saveWorkoutSession = async (session: Omit<WorkoutSession, 'userId'>): Promise<void> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("User must be logged in to save workout");
  }

  try {
    const workoutData: any = {
      userId: user.uid,
      workoutType: session.workoutType,
      date: Timestamp.fromDate(session.date),
      duration: session.duration,
      totalReps: session.totalReps,
      correctReps: session.correctReps,
      incorrectReps: session.incorrectReps,
      caloriesBurned: session.caloriesBurned,
      averageFormScore: session.averageFormScore,
      notes: session.notes || '',
      createdAt: Timestamp.now()
    };

    if ((session as any).perRepDetails) {
      workoutData.perRepDetails = (session as any).perRepDetails.map((d: any) => ({
        repNumber: d.repNumber,
        duration: d.duration,
        angles: d.angles || {},
        mistakes: d.mistakes || []
      }));
    }

    await addDoc(collection(db, "workouts"), workoutData);
    console.log("✅ Workout session saved successfully");
  } catch (error) {
    console.error("❌ Error saving workout session:", error);
    throw error;
  }
};

/**
 * Get workout statistics for a user
 */
export const getWorkoutStats = async (workoutType?: 'pushup' | 'squat'): Promise<WorkoutStats> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("User must be logged in");
  }

  try {
    const workoutsRef = collection(db, "workouts");
    let q = query(
      workoutsRef,
      where("userId", "==", user.uid),
      orderBy("date", "desc")
    );

    if (workoutType) {
      q = query(q, where("workoutType", "==", workoutType));
    }

    const querySnapshot = await getDocs(q);
    
    let totalWorkouts = 0;
    let totalReps = 0;
    let totalDuration = 0;
    let totalCalories = 0;
    let correctPostures = 0;
    let incorrectPostures = 0;
    let lastWorkout: Date | null = null;
    let lastSessionCalories = 0;
    let lastSessionCorrectPostures = 0;

    querySnapshot.forEach((docSnap) => {
      const data: any = docSnap.data();
      totalWorkouts++;
      totalReps += data.totalReps || 0;
      totalDuration += data.duration || 0;
      totalCalories += data.caloriesBurned || 0;
      correctPostures += data.correctReps || 0;
      incorrectPostures += data.incorrectReps || 0;

      if (!lastWorkout && data.date) {
        lastWorkout = data.date.toDate();
        lastSessionCalories = data.caloriesBurned || 0;
        lastSessionCorrectPostures = data.correctReps || 0;
      }
    });

    return {
      totalWorkouts,
      totalReps,
      totalDuration,
      totalCalories,
      correctPostures,
      incorrectPostures,
      lastWorkout,
      lastSessionCalories,
      lastSessionCorrectPostures
    };
  } catch (error) {
    console.error("❌ Error fetching workout stats:", error);
    throw error;
  }
};

/**
 * Get recent workout history
 */
export const getRecentWorkouts = async (limitCount: number = 10): Promise<WorkoutSession[]> => {
  const user = auth.currentUser;
  if (!user) {
    throw new Error("User must be logged in");
  }

  try {
    const workoutsRef = collection(db, "workouts");
    const q = query(
      workoutsRef,
      where("userId", "==", user.uid),
      orderBy("date", "desc"),
      limit(limitCount)
    );

    const querySnapshot = await getDocs(q);
    const workouts: WorkoutSession[] = [];

    querySnapshot.forEach((docSnap) => {
      const data: any = docSnap.data();
      workouts.push({
        userId: data.userId,
        workoutType: data.workoutType,
        date: data.date.toDate(),
        duration: data.duration,
        totalReps: data.totalReps,
        correctReps: data.correctReps,
        incorrectReps: data.incorrectReps,
        caloriesBurned: data.caloriesBurned,
        averageFormScore: data.averageFormScore,
        notes: data.notes
      });
    });

    return workouts;
  } catch (error) {
    console.error("❌ Error fetching recent workouts:", error);
    throw error;
  }
};

/**
 * Calculate calories burned based on workout type and reps
 */
export const calculateCaloriesBurned = (workoutType: 'pushup' | 'squat', reps: number, duration: number): number => {
  const calPerRep = workoutType === 'pushup' ? 0.32 : 0.43;
  const baseCal = (duration / 60) * 0.5;
  return Math.round(calPerRep * reps + baseCal);
};

/**
 * Calculate average form score
 */
export const calculateFormScore = (correctReps: number, incorrectReps: number): number => {
  const total = correctReps + incorrectReps;
  if (total === 0) return 0;
  return Math.round((correctReps / total) * 100);
};
