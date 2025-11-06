import { auth, db, rtdb } from '@/firebase-config';
import { collection, addDoc, query, where, getDocs, orderBy, limit } from 'firebase/firestore';
import { ref, set, onValue } from 'firebase/database';
import { BiomechanicalAnalyzer } from './biomechanical-analyzer';

interface WorkoutSession {
  userId: string;
  type: string;
  startTime: Date;
  endTime: Date;
  exercises: Exercise[];
  metrics: WorkoutMetrics;
  feedback: WorkoutFeedback;
}

interface Exercise {
  name: string;
  sets: number;
  reps: number;
  weight?: number;
  duration?: number;
  formScore: number;
  correctPostures: number;
  incorrectPostures: number;
}

interface WorkoutMetrics {
  totalDuration: number;
  caloriesBurned: number;
  averageFormScore: number;
  peakHeartRate?: number;
  averageHeartRate?: number;
  totalVolume: number;
}

interface WorkoutFeedback {
  overallScore: number;
  strengthAreas: string[];
  improvementAreas: string[];
  recommendations: string[];
}

interface UserStats {
  totalWorkouts: number;
  totalDuration: number;
  totalCalories: number;
  weeklyStreak: number;
  monthlyWorkouts: number;
  personalBests: Record<string, number>;
  recentFormScores: number[];
}

export class WorkoutService {
  private biomechanicalAnalyzer: BiomechanicalAnalyzer;
  private readonly STREAK_THRESHOLD = 24 * 60 * 60 * 1000; // 24 hours in milliseconds

  constructor() {
    this.biomechanicalAnalyzer = new BiomechanicalAnalyzer();
  }

  async startWorkoutSession(type: string): Promise<string> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const session: WorkoutSession = {
      userId: user.uid,
      type,
      startTime: new Date(),
      endTime: new Date(), // Will be updated when session ends
      exercises: [],
      metrics: {
        totalDuration: 0,
        caloriesBurned: 0,
        averageFormScore: 0,
        totalVolume: 0
      },
      feedback: {
        overallScore: 0,
        strengthAreas: [],
        improvementAreas: [],
        recommendations: []
      }
    };

    const docRef = await addDoc(collection(db, 'workoutSessions'), session);
    return docRef.id;
  }

  async logExercise(
    sessionId: string,
    exerciseData: Omit<Exercise, 'formScore' | 'correctPostures' | 'incorrectPostures'>
  ): Promise<void> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const exercise: Exercise = {
      ...exerciseData,
      formScore: 0,
      correctPostures: 0,
      incorrectPostures: 0
    };

    // Update exercise metrics in real-time
    const exerciseRef = ref(rtdb, `workouts/${sessionId}/exercises/${exercise.name}`);
    await set(exerciseRef, exercise);
  }

  async processPostureFrame(
    sessionId: string,
    exerciseName: string,
    poseKeypoints: number[][],
    userWeight: number
  ): Promise<void> {
    const analysis = await this.biomechanicalAnalyzer.analyzeBiomechanics(
      poseKeypoints,
      exerciseName,
      userWeight
    );

    const isCorrectForm = analysis.formAssessment.overallScore >= 0.7;
    const exerciseRef = ref(rtdb, `workouts/${sessionId}/exercises/${exerciseName}`);

    onValue(exerciseRef, (snapshot) => {
      const exercise = snapshot.val();
      if (exercise) {
        exercise.formScore = (exercise.formScore + analysis.formAssessment.overallScore) / 2;
        exercise.correctPostures += isCorrectForm ? 1 : 0;
        exercise.incorrectPostures += isCorrectForm ? 0 : 1;
        set(exerciseRef, exercise);
      }
    }, { onlyOnce: true });
  }

  async endWorkoutSession(sessionId: string): Promise<void> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    // Calculate final metrics and generate feedback
    const sessionRef = ref(rtdb, `workouts/${sessionId}`);
    onValue(sessionRef, async (snapshot) => {
      const session = snapshot.val();
      if (session) {
        session.endTime = new Date();
        session.metrics = await this.calculateFinalMetrics(session);
        session.feedback = await this.generateWorkoutFeedback(session);

        // Update user stats
        await this.updateUserStats(user.uid, session);

        // Store final session data in Firestore
        await addDoc(collection(db, 'completedWorkouts'), session);
      }
    }, { onlyOnce: true });
  }

  private async calculateFinalMetrics(session: WorkoutSession): Promise<WorkoutMetrics> {
    const duration = session.endTime.getTime() - session.startTime.getTime();
    let totalFormScore = 0;
    let totalVolume = 0;

    session.exercises.forEach(exercise => {
      totalFormScore += exercise.formScore;
      totalVolume += (exercise.weight || 0) * exercise.sets * exercise.reps;
    });

    return {
      totalDuration: duration,
      caloriesBurned: this.calculateCaloriesBurned(duration, session.type),
      averageFormScore: totalFormScore / session.exercises.length,
      totalVolume
    };
  }

  private calculateCaloriesBurned(duration: number, workoutType: string): number {
    // MET values for different workout types
    const metValues: Record<string, number> = {
      'strength': 6.0,
      'cardio': 7.0,
      'hiit': 8.0,
      'yoga': 3.0
    };

    const met = metValues[workoutType] || 5.0; // Default MET value
    const durationHours = duration / (1000 * 60 * 60);
    const userWeight = 70; // TODO: Get actual user weight

    // Calories = MET × Weight (kg) × Duration (hours)
    return Math.round(met * userWeight * durationHours);
  }

  private async generateWorkoutFeedback(session: WorkoutSession): Promise<WorkoutFeedback> {
    const formScores = session.exercises.map(e => e.formScore);
    const avgFormScore = formScores.reduce((a, b) => a + b, 0) / formScores.length;

    const strengthAreas: string[] = [];
    const improvementAreas: string[] = [];

    session.exercises.forEach(exercise => {
      if (exercise.formScore >= 0.8) {
        strengthAreas.push(\`Excellent form on \${exercise.name}\`);
      } else if (exercise.formScore < 0.6) {
        improvementAreas.push(\`Form improvement needed on \${exercise.name}\`);
      }
    });

    const recommendations = this.generateRecommendations(session);

    return {
      overallScore: avgFormScore * 100,
      strengthAreas,
      improvementAreas,
      recommendations
    };
  }

  private generateRecommendations(session: WorkoutSession): string[] {
    const recommendations: string[] = [];
    const avgFormScore = session.metrics.averageFormScore;

    if (avgFormScore < 0.6) {
      recommendations.push('Focus on proper form before increasing weights');
      recommendations.push('Consider scheduling a form check session');
    } else if (avgFormScore > 0.8) {
      recommendations.push('Consider increasing weights for continued progress');
    }

    if (session.exercises.some(e => e.incorrectPostures > e.correctPostures)) {
      recommendations.push('Review exercise tutorials to improve form');
    }

    return recommendations;
  }

  private async updateUserStats(userId: string, session: WorkoutSession): Promise<void> {
    const userStatsRef = ref(rtdb, \`users/\${userId}/stats\`);
    
    onValue(userStatsRef, async (snapshot) => {
      const stats = snapshot.val() || this.initializeUserStats();
      
      stats.totalWorkouts += 1;
      stats.totalDuration += session.metrics.totalDuration;
      stats.totalCalories += session.metrics.caloriesBurned;
      
      // Update weekly streak
      const lastWorkout = new Date(stats.lastWorkoutDate || 0);
      const currentDate = new Date();
      if (currentDate.getTime() - lastWorkout.getTime() <= this.STREAK_THRESHOLD) {
        stats.weeklyStreak += 1;
      } else {
        stats.weeklyStreak = 1;
      }
      
      stats.lastWorkoutDate = currentDate.toISOString();
      
      // Update monthly workouts
      const currentMonth = currentDate.getMonth();
      if (!stats.monthlyWorkouts[currentMonth]) {
        stats.monthlyWorkouts[currentMonth] = 0;
      }
      stats.monthlyWorkouts[currentMonth] += 1;
      
      // Update personal bests
      session.exercises.forEach(exercise => {
        const exerciseKey = \`\${exercise.name}_weight\`;
        if (exercise.weight && (!stats.personalBests[exerciseKey] || exercise.weight > stats.personalBests[exerciseKey])) {
          stats.personalBests[exerciseKey] = exercise.weight;
        }
      });
      
      // Update form scores history
      stats.recentFormScores.push(session.metrics.averageFormScore);
      if (stats.recentFormScores.length > 10) {
        stats.recentFormScores.shift();
      }
      
      await set(userStatsRef, stats);
    }, { onlyOnce: true });
  }

  private initializeUserStats(): UserStats {
    return {
      totalWorkouts: 0,
      totalDuration: 0,
      totalCalories: 0,
      weeklyStreak: 0,
      monthlyWorkouts: {},
      personalBests: {},
      recentFormScores: []
    };
  }

  async getWorkoutHistory(limit: number = 10): Promise<WorkoutSession[]> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const workoutsRef = collection(db, 'completedWorkouts');
    const q = query(
      workoutsRef,
      where('userId', '==', user.uid),
      orderBy('endTime', 'desc'),
      limit(limit)
    );

    const querySnapshot = await getDocs(q);
    return querySnapshot.docs.map(doc => doc.data() as WorkoutSession);
  }

  async getUserStats(): Promise<UserStats> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const statsRef = ref(rtdb, \`users/\${user.uid}/stats\`);
    return new Promise((resolve, reject) => {
      onValue(statsRef, (snapshot) => {
        const stats = snapshot.val() || this.initializeUserStats();
        resolve(stats);
      }, { onlyOnce: true }, reject);
    });
  }
}