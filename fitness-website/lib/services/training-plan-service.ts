import { UserProfile, WorkoutPreferences, FitnessGoal } from '@/types/user';

export interface Exercise {
  name: string;
  sets: number;
  reps: number;
  restTime: number; // in seconds
  technique: string;
  targetMuscles: string[];
  difficulty: 'beginner' | 'intermediate' | 'advanced';
  requiresEquipment: boolean;
  equipment?: string[];
}

export interface WorkoutPlan {
  userId: string;
  startDate: Date;
  endDate: Date;
  workouts: DailyWorkout[];
  targetCalories: number;
  proteinTarget: number;
  progressMetrics: string[];
}

export interface DailyWorkout {
  day: number;
  exercises: Exercise[];
  totalDuration: number;
  calorieTarget: number;
  focusAreas: string[];
  restPeriods: number[];
}

export class TrainingPlanService {
  private calculateBMR(profile: UserProfile): number {
    // Mifflin-St Jeor Equation
    const { weight, height, age } = profile;
    // BMR calculation
    const bmr = 10 * weight + 6.25 * height - 5 * age + 5;
    return bmr;
  }

  private calculateTDEE(bmr: number, activityLevel: string): number {
    const activityMultipliers = {
      sedentary: 1.2,
      lightlyActive: 1.375,
      moderatelyActive: 1.55,
      veryActive: 1.725,
      extremelyActive: 1.9,
    };
    
    const multiplier = activityMultipliers[activityLevel as keyof typeof activityMultipliers] || 1.2;
    return bmr * multiplier;
  }

  private generateExercisePlan(
    goals: FitnessGoal[],
    preferences: WorkoutPreferences,
    userLevel: string
  ): Exercise[] {
    // This would connect to an AI model to generate personalized exercises
    // For now, returning a sample exercise plan
    return [
      {
        name: "Push-ups",
        sets: 3,
        reps: 12,
        restTime: 60,
        technique: "Keep body straight, lower chest to ground",
        targetMuscles: ["chest", "shoulders", "triceps"],
        difficulty: "beginner",
        requiresEquipment: false
      },
      // Add more exercises based on goals and preferences
    ];
  }

  async generatePersonalizedPlan(
    profile: UserProfile,
    preferences: WorkoutPreferences
  ): Promise<WorkoutPlan> {
    const bmr = this.calculateBMR(profile);
    const tdee = this.calculateTDEE(bmr, profile.activityLevel);
    
    let targetCalories = tdee;
    if (profile.fitnessGoals.includes('weightLoss')) {
      targetCalories = tdee - 500; // 500 calorie deficit for weight loss
    } else if (profile.fitnessGoals.includes('muscleGain')) {
      targetCalories = tdee + 300; // 300 calorie surplus for muscle gain
    }

    const workouts: DailyWorkout[] = [];
    for (let i = 0; i < preferences.workoutFrequency; i++) {
      const exercises = this.generateExercisePlan(
        profile.fitnessGoals,
        preferences,
        'beginner' // This would be determined by assessment
      );

      workouts.push({
        day: i + 1,
        exercises,
        totalDuration: preferences.preferredWorkoutDuration,
        calorieTarget: Math.round(targetCalories),
        focusAreas: exercises.flatMap(e => e.targetMuscles),
        restPeriods: [60, 90, 60] // Example rest periods between sets
      });
    }

    return {
      userId: profile.id,
      startDate: new Date(),
      endDate: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days plan
      workouts,
      targetCalories: Math.round(targetCalories),
      proteinTarget: Math.round(profile.weight * 1.6), // 1.6g protein per kg bodyweight
      progressMetrics: ['weight', 'measurements', 'progress_photos', 'strength_gains']
    };
  }

  async updatePlanBasedOnProgress(
    currentPlan: WorkoutPlan,
    recentPerformance: any // This would be your performance metrics type
  ): Promise<WorkoutPlan> {
    // AI-driven plan adjustment based on user's progress
    // This would analyze performance data and adjust the plan accordingly
    return currentPlan; // Placeholder return
  }
}