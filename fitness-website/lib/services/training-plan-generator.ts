import { auth, db } from '@/firebase-config';
import { collection, addDoc, query, where, getDocs, orderBy } from 'firebase/firestore';
import * as tf from '@tensorflow/tfjs';

interface TrainingPlan {
  userId: string;
  startDate: Date;
  endDate: Date;
  goal: string;
  level: string;
  schedule: WeeklySchedule[];
  adaptations: PlanAdaptation[];
  metrics: PlanMetrics;
}

interface WeeklySchedule {
  weekNumber: number;
  workouts: PlannedWorkout[];
  totalVolume: number;
  intensityScore: number;
  recoveryDays: number;
}

interface PlannedWorkout {
  day: number;
  type: string;
  exercises: PlannedExercise[];
  duration: number;
  intensity: number;
  primaryFocus: string[];
  progressionScheme: string;
}

interface PlannedExercise {
  name: string;
  sets: number;
  reps: number;
  weight?: number;
  rpe?: number;
  restPeriod: number;
  progressionRule: string;
}

interface PlanAdaptation {
  date: Date;
  reason: string;
  changes: PlanChange[];
  performanceImpact: number;
}

interface PlanChange {
  type: 'volume' | 'intensity' | 'exercise' | 'rest';
  oldValue: any;
  newValue: any;
  explanation: string;
}

interface PlanMetrics {
  adherenceRate: number;
  progressionRate: number;
  recoveryQuality: number;
  performanceImprovement: number;
  injuryRiskScore: number;
}

interface UserProfile {
  age: number;
  weight: number;
  height: number;
  gender: string;
  experienceLevel: string;
  fitnessGoals: string[];
  limitations: string[];
  preferences: {
    workoutFrequency: number;
    preferredDays: number[];
    sessionDuration: number;
    exercisePreferences: string[];
  };
}

export class TrainingPlanGenerator {
  private model: tf.LayersModel | null = null;
  
  constructor() {
    this.initializeModel();
  }

  private async initializeModel() {
    try {
      this.model = await tf.loadLayersModel('/models/training-planner/model.json');
      
      // Warm up the model
      const dummyInput = tf.zeros([1, 20]); // Input features shape
      await this.model.predict(dummyInput) as tf.Tensor;
      dummyInput.dispose();
    } catch (error) {
      console.error('Error initializing training plan model:', error);
      throw new Error('Failed to initialize training plan generator model');
    }
  }

  async generateTrainingPlan(duration: number): Promise<TrainingPlan> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const userProfile = await this.getUserProfile();
    const trainingHistory = await this.getTrainingHistory();
    const planFeatures = this.preprocessPlanFeatures(userProfile, trainingHistory);

    const prediction = await this.model!.predict(planFeatures) as tf.Tensor;
    const planParameters = await prediction.array();
    planFeatures.dispose();
    prediction.dispose();

    const plan = await this.createPlanFromParameters(
      planParameters[0],
      userProfile,
      duration
    );

    await this.savePlan(plan);
    return plan;
  }

  private async getUserProfile(): Promise<UserProfile> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const profileRef = collection(db, 'userProfiles');
    const q = query(profileRef, where('userId', '==', user.uid));
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
      throw new Error('User profile not found');
    }

    return snapshot.docs[0].data() as UserProfile;
  }

  private async getTrainingHistory(): Promise<any[]> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const historyRef = collection(db, 'completedWorkouts');
    const q = query(
      historyRef,
      where('userId', '==', user.uid),
      orderBy('endTime', 'desc'),
      where('endTime', '>=', new Date(Date.now() - 30 * 24 * 60 * 60 * 1000))
    );

    const snapshot = await getDocs(q);
    return snapshot.docs.map(doc => doc.data());
  }

  private preprocessPlanFeatures(
    profile: UserProfile,
    history: any[]
  ): tf.Tensor {
    // Convert user profile and training history into model features
    const features = [
      profile.age / 100, // Normalize age
      profile.weight / 200, // Normalize weight
      profile.height / 200, // Normalize height
      profile.experienceLevel === 'beginner' ? 0 : 
        profile.experienceLevel === 'intermediate' ? 0.5 : 1,
      profile.preferences.workoutFrequency / 7,
      ...this.encodeTrainingHistory(history)
    ];

    return tf.tensor2d([features], [1, features.length]);
  }

  private encodeTrainingHistory(history: any[]): number[] {
    const features = [];
    
    // Average workout frequency
    features.push(history.length / 30);
    
    // Average workout duration
    const avgDuration = history.reduce((acc, workout) => 
      acc + workout.metrics.totalDuration, 0) / history.length;
    features.push(avgDuration / (60 * 60 * 1000)); // Convert to hours
    
    // Average workout intensity
    const avgIntensity = history.reduce((acc, workout) =>
      acc + workout.metrics.averageFormScore, 0) / history.length;
    features.push(avgIntensity);
    
    return features;
  }

  private async createPlanFromParameters(
    parameters: number[],
    profile: UserProfile,
    duration: number
  ): Promise<TrainingPlan> {
    const workoutsPerWeek = Math.round(parameters[0] * 7);
    const startDate = new Date();
    const endDate = new Date();
    endDate.setDate(endDate.getDate() + duration);

    const weeklySchedules: WeeklySchedule[] = [];
    const numberOfWeeks = Math.ceil(duration / 7);

    for (let week = 0; week < numberOfWeeks; week++) {
      const schedule = await this.generateWeeklySchedule(
        week,
        workoutsPerWeek,
        parameters,
        profile
      );
      weeklySchedules.push(schedule);
    }

    return {
      userId: auth.currentUser!.uid,
      startDate,
      endDate,
      goal: profile.fitnessGoals[0],
      level: profile.experienceLevel,
      schedule: weeklySchedules,
      adaptations: [],
      metrics: this.initializePlanMetrics()
    };
  }

  private async generateWeeklySchedule(
    week: number,
    workoutsPerWeek: number,
    parameters: number[],
    profile: UserProfile
  ): Promise<WeeklySchedule> {
    const workouts: PlannedWorkout[] = [];
    const workoutDays = this.distributeWorkoutDays(workoutsPerWeek, profile.preferences.preferredDays);

    for (const day of workoutDays) {
      const workout = await this.generateWorkout(
        day,
        week,
        parameters,
        profile
      );
      workouts.push(workout);
    }

    const totalVolume = workouts.reduce((acc, w) => acc + this.calculateWorkoutVolume(w), 0);
    const intensityScore = workouts.reduce((acc, w) => acc + w.intensity, 0) / workouts.length;

    return {
      weekNumber: week + 1,
      workouts,
      totalVolume,
      intensityScore,
      recoveryDays: 7 - workoutsPerWeek
    };
  }

  private distributeWorkoutDays(
    workoutsPerWeek: number,
    preferredDays: number[]
  ): number[] {
    const days = preferredDays.length >= workoutsPerWeek
      ? preferredDays.slice(0, workoutsPerWeek)
      : Array.from({ length: 7 }, (_, i) => i)
          .sort(() => Math.random() - 0.5)
          .slice(0, workoutsPerWeek);

    return days.sort((a, b) => a - b);
  }

  private async generateWorkout(
    day: number,
    week: number,
    parameters: number[],
    profile: UserProfile
  ): Promise<PlannedWorkout> {
    const workoutType = this.determineWorkoutType(day, profile.fitnessGoals);
    const exercises = await this.generateExercises(
      workoutType,
      profile.experienceLevel,
      week
    );

    return {
      day,
      type: workoutType,
      exercises,
      duration: Math.round(profile.preferences.sessionDuration),
      intensity: this.calculateWorkoutIntensity(exercises, week),
      primaryFocus: this.determinePrimaryFocus(exercises),
      progressionScheme: this.determineProgressionScheme(profile.experienceLevel)
    };
  }

  private determineWorkoutType(day: number, goals: string[]): string {
    const primaryGoal = goals[0];
    
    switch (primaryGoal) {
      case 'strength':
        return day % 2 === 0 ? 'strength' : 'hypertrophy';
      case 'endurance':
        return day % 2 === 0 ? 'cardio' : 'circuit';
      case 'weight_loss':
        return ['hiit', 'circuit', 'cardio'][day % 3];
      default:
        return 'full_body';
    }
  }

  private async generateExercises(
    workoutType: string,
    level: string,
    week: number
  ): Promise<PlannedExercise[]> {
    // Implementation to generate appropriate exercises based on type and level
    const exercises: PlannedExercise[] = [];
    // ... generate exercises based on workout type and level
    return exercises;
  }

  private calculateWorkoutIntensity(exercises: PlannedExercise[], week: number): number {
    return exercises.reduce((acc, exercise) => {
      const volumeLoad = exercise.sets * exercise.reps * (exercise.weight || 1);
      const intensityFactor = exercise.rpe ? exercise.rpe / 10 : 0.7;
      return acc + (volumeLoad * intensityFactor);
    }, 0) * (1 + week * 0.05); // Progressive overload
  }

  private calculateWorkoutVolume(workout: PlannedWorkout): number {
    return workout.exercises.reduce((acc, exercise) => {
      return acc + (exercise.sets * exercise.reps * (exercise.weight || 1));
    }, 0);
  }

  private determinePrimaryFocus(exercises: PlannedExercise[]): string[] {
    // Implementation to determine the main muscle groups / movement patterns
    return ['strength', 'hypertrophy'];
  }

  private determineProgressionScheme(level: string): string {
    switch (level) {
      case 'beginner':
        return 'linear';
      case 'intermediate':
        return 'undulating';
      case 'advanced':
        return 'block';
      default:
        return 'linear';
    }
  }

  private initializePlanMetrics(): PlanMetrics {
    return {
      adherenceRate: 0,
      progressionRate: 0,
      recoveryQuality: 0,
      performanceImprovement: 0,
      injuryRiskScore: 0
    };
  }

  private async savePlan(plan: TrainingPlan): Promise<void> {
    await addDoc(collection(db, 'trainingPlans'), plan);
  }

  async adaptPlan(planId: string, feedback: any): Promise<TrainingPlan> {
    // Implementation for adapting the plan based on user feedback and performance
    return {} as TrainingPlan;
  }

  async evaluatePlanProgress(planId: string): Promise<PlanMetrics> {
    // Implementation for evaluating plan effectiveness
    return {} as PlanMetrics;
  }
}