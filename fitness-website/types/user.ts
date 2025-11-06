export interface UserProfile {
  id: string;
  name: string;
  email: string;
  age: number;
  height: number; // in cm
  weight: number; // in kg
  fitnessGoals: FitnessGoal[];
  activityLevel: ActivityLevel;
  dietaryPreferences?: string[];
  medicalConditions?: string[];
  createdAt: Date;
  updatedAt: Date;
}

export interface FitnessMetrics {
  userId: string;
  weight: number;
  bodyFat?: number;
  muscleMass?: number;
  dailyCalorieIntake: number;
  dailyProteinIntake: number;
  dailyWaterIntake: number;
  date: Date;
}

export type FitnessGoal = 
  | 'weightLoss'
  | 'muscleGain'
  | 'maintenance'
  | 'endurance'
  | 'strength'
  | 'flexibility';

export type ActivityLevel = 
  | 'sedentary'
  | 'lightlyActive'
  | 'moderatelyActive'
  | 'veryActive'
  | 'extremelyActive';

export interface WorkoutPreferences {
  userId: string;
  preferredWorkoutDuration: number; // in minutes
  workoutFrequency: number; // sessions per week
  preferredWorkoutTypes: string[];
  availableEquipment: string[];
  injuryHistory?: string[];
}

export interface BadgeAchievement {
  userId: string;
  badgeId: string;
  earnedDate: Date;
  workoutStreak: number;
  totalWorkouts: number;
  specialAchievements: string[];
}