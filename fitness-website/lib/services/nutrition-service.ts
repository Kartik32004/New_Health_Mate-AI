import { auth, db, rtdb } from '@/firebase-config';export interface NutritionPlan {

import { collection, addDoc, query, where, getDocs, orderBy, limit } from 'firebase/firestore';  userId: string;

import { ref, set, onValue } from 'firebase/database';  dailyCalorieTarget: number;

  macroTargets: MacroTargets;

interface NutritionLog {  mealPlan: MealPlan[];

  userId: string;  restrictions: string[];

  date: Date;  preferences: string[];

  meals: Meal[];}

  totalNutrition: NutritionMetrics;

  waterIntake: number;export interface MacroTargets {

  goals: NutritionGoals;  protein: number; // in grams

  adherenceScore: number;  carbs: number;

}  fats: number;

  fiber: number;

interface Meal {}

  name: string;

  time: Date;export interface MealPlan {

  foods: FoodItem[];  day: number;

  nutrition: NutritionMetrics;  meals: Meal[];

}  totalCalories: number;

  totalMacros: MacroTargets;

interface FoodItem {}

  name: string;

  servingSize: number;export interface Meal {

  servingUnit: string;  name: string;

  nutrition: NutritionMetrics;  timeOfDay: 'breakfast' | 'lunch' | 'dinner' | 'snack';

}  foods: FoodItem[];

  totalCalories: number;

interface NutritionMetrics {  macros: MacroTargets;

  calories: number;  preparationTime: number; // in minutes

  protein: number;  recipe?: string;

  carbs: number;}

  fat: number;

  fiber: number;export interface FoodItem {

  sugar: number;  name: string;

  sodium: number;  servingSize: number;

}  unit: string;

  calories: number;

interface NutritionGoals {  macros: MacroTargets;

  dailyCalories: number;  micronutrients?: Record<string, number>;

  proteinTarget: number;}

  carbsTarget: number;

  fatTarget: number;export interface DailyNutritionLog {

  waterTarget: number;  userId: string;

}  date: Date;

  meals: LoggedMeal[];

interface NutritionStats {  totalCalories: number;

  averageCalories: number;  totalMacros: MacroTargets;

  averageProtein: number;  waterIntake: number; // in ml

  averageCarbs: number;  supplements?: string[];

  averageFat: number;}

  adherenceRate: number;

  weeklyTrend: 'increasing' | 'decreasing' | 'stable';export interface LoggedMeal extends Meal {

  consistentMeals: boolean;  loggedAt: Date;

}  completionRate: number; // percentage of planned meal consumed

}

export class NutritionService {

  private readonly WATER_REMINDER_THRESHOLD = 2 * 60 * 60 * 1000; // 2 hoursexport class NutritionService {

  async generateMealPlan(

  async logMeal(meal: Omit<Meal, 'nutrition'>): Promise<string> {    calorieTarget: number,

    const user = auth.currentUser;    preferences: string[],

    if (!user) throw new Error('User not authenticated');    restrictions: string[]

  ): Promise<NutritionPlan> {

    const mealWithNutrition: Meal = {    // Calculate macro splits based on goals

      ...meal,    const macroTargets = this.calculateMacroTargets(calorieTarget);

      nutrition: this.calculateMealNutrition(meal.foods)    

    };    // Generate daily meal plans

    const mealPlan = await this.createDailyMealPlans(

    const todayLog = await this.getTodayLog();      calorieTarget,

    if (todayLog) {      macroTargets,

      todayLog.meals.push(mealWithNutrition);      preferences,

      todayLog.totalNutrition = this.calculateDailyNutrition(todayLog.meals);      restrictions

      todayLog.adherenceScore = this.calculateAdherenceScore(todayLog);    );

      await this.updateNutritionLog(todayLog);

      return todayLog.date.toISOString();    return {

    } else {      userId: 'user-id', // This would be passed in

      const newLog: NutritionLog = {      dailyCalorieTarget: calorieTarget,

        userId: user.uid,      macroTargets,

        date: new Date(),      mealPlan,

        meals: [mealWithNutrition],      restrictions,

        totalNutrition: this.calculateDailyNutrition([mealWithNutrition]),      preferences

        waterIntake: 0,    };

        goals: await this.getUserNutritionGoals(),  }

        adherenceScore: 0

      };  private calculateMacroTargets(calories: number): MacroTargets {

      const docRef = await addDoc(collection(db, 'nutritionLogs'), newLog);    // Example macro split: 30% protein, 40% carbs, 30% fat

      return docRef.id;    return {

    }      protein: Math.round((calories * 0.3) / 4), // 4 calories per gram of protein

  }      carbs: Math.round((calories * 0.4) / 4), // 4 calories per gram of carbs

      fats: Math.round((calories * 0.3) / 9), // 9 calories per gram of fat

  async logWaterIntake(amount: number): Promise<void> {      fiber: 30 // Fixed target, adjust based on needs

    const user = auth.currentUser;    };

    if (!user) throw new Error('User not authenticated');  }



    const todayLog = await this.getTodayLog();  private async createDailyMealPlans(

    if (todayLog) {    calorieTarget: number,

      todayLog.waterIntake += amount;    macroTargets: MacroTargets,

      await this.updateNutritionLog(todayLog);    preferences: string[],

    } else {    restrictions: string[]

      const goals = await this.getUserNutritionGoals();  ): Promise<MealPlan[]> {

      const newLog: NutritionLog = {    // This would connect to a food database and use AI to generate appropriate meals

        userId: user.uid,    // For now, returning a sample meal plan

        date: new Date(),    const sampleMealPlan: MealPlan = {

        meals: [],      day: 1,

        totalNutrition: this.getEmptyNutritionMetrics(),      meals: [

        waterIntake: amount,        {

        goals,          name: 'Breakfast',

        adherenceScore: 0          timeOfDay: 'breakfast',

      };          foods: [

      await addDoc(collection(db, 'nutritionLogs'), newLog);            {

    }              name: 'Oatmeal with berries',

  }              servingSize: 100,

              unit: 'g',

  private calculateMealNutrition(foods: FoodItem[]): NutritionMetrics {              calories: 150,

    return foods.reduce((total, food) => ({              macros: {

      calories: total.calories + food.nutrition.calories,                protein: 5,

      protein: total.protein + food.nutrition.protein,                carbs: 27,

      carbs: total.carbs + food.nutrition.carbs,                fats: 3,

      fat: total.fat + food.nutrition.fat,                fiber: 4

      fiber: total.fiber + food.nutrition.fiber,              }

      sugar: total.sugar + food.nutrition.sugar,            }

      sodium: total.sodium + food.nutrition.sodium          ],

    }), this.getEmptyNutritionMetrics());          totalCalories: 150,

  }          macros: {

            protein: 5,

  private calculateDailyNutrition(meals: Meal[]): NutritionMetrics {            carbs: 27,

    return meals.reduce((total, meal) => ({            fats: 3,

      calories: total.calories + meal.nutrition.calories,            fiber: 4

      protein: total.protein + meal.nutrition.protein,          },

      carbs: total.carbs + meal.nutrition.carbs,          preparationTime: 10

      fat: total.fat + meal.nutrition.fat,        }

      fiber: total.fiber + meal.nutrition.fiber,        // Add more meals

      sugar: total.sugar + meal.nutrition.sugar,      ],

      sodium: total.sodium + meal.nutrition.sodium      totalCalories: 150,

    }), this.getEmptyNutritionMetrics());      totalMacros: {

  }        protein: 5,

        carbs: 27,

  private getEmptyNutritionMetrics(): NutritionMetrics {        fats: 3,

    return {        fiber: 4

      calories: 0,      }

      protein: 0,    };

      carbs: 0,

      fat: 0,    return [sampleMealPlan];

      fiber: 0,  }

      sugar: 0,

      sodium: 0  async logMeal(mealData: Partial<LoggedMeal>): Promise<DailyNutritionLog> {

    };    // This would save the meal to the database and update daily totals

  }    // For now, returning a sample log

    return {

  private async getUserNutritionGoals(): Promise<NutritionGoals> {      userId: 'user-id',

    const user = auth.currentUser;      date: new Date(),

    if (!user) throw new Error('User not authenticated');      meals: [],

      totalCalories: 0,

    const goalsRef = ref(rtdb, `users/${user.uid}/nutritionGoals`);      totalMacros: {

    return new Promise((resolve, reject) => {        protein: 0,

      onValue(goalsRef, (snapshot) => {        carbs: 0,

        const goals = snapshot.val() || this.getDefaultNutritionGoals();        fats: 0,

        resolve(goals);        fiber: 0

      }, { onlyOnce: true }, reject);      },

    });      waterIntake: 0

  }    };

  }

  private getDefaultNutritionGoals(): NutritionGoals {

    return {  async generateRecommendations(

      dailyCalories: 2000,    nutritionHistory: DailyNutritionLog[],

      proteinTarget: 150,    goals: string[]

      carbsTarget: 250,  ): Promise<string[]> {

      fatTarget: 67,    // Analyze nutrition history and generate personalized recommendations

      waterTarget: 3000 // in ml    const recommendations: string[] = [];

    };    

  }    // Example analysis

    const averageCalories = nutritionHistory.reduce(

  private calculateAdherenceScore(log: NutritionLog): number {      (acc, day) => acc + day.totalCalories,

    const { totalNutrition, goals, waterIntake } = log;      0

        ) / nutritionHistory.length;

    const calorieScore = Math.min(

      1,    if (averageCalories < 1500) {

      totalNutrition.calories / goals.dailyCalories      recommendations.push(

    );        'Consider increasing your calorie intake to support your activity level'

          );

    const proteinScore = Math.min(    }

      1,

      totalNutrition.protein / goals.proteinTarget    // Add more sophisticated analysis and recommendations

    );

        return recommendations;

    const waterScore = Math.min(  }

      1,}
      waterIntake / goals.waterTarget
    );
    
    return (calorieScore * 0.4 + proteinScore * 0.4 + waterScore * 0.2) * 100;
  }

  async getNutritionStats(days: number = 7): Promise<NutritionStats> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - days);

    const logsRef = collection(db, 'nutritionLogs');
    const q = query(
      logsRef,
      where('userId', '==', user.uid),
      where('date', '>=', startDate),
      where('date', '<=', endDate),
      orderBy('date', 'desc')
    );

    const querySnapshot = await getDocs(q);
    const logs = querySnapshot.docs.map(doc => doc.data() as NutritionLog);

    const stats = this.calculateNutritionStats(logs);
    return stats;
  }

  private calculateNutritionStats(logs: NutritionLog[]): NutritionStats {
    if (logs.length === 0) {
      return {
        averageCalories: 0,
        averageProtein: 0,
        averageCarbs: 0,
        averageFat: 0,
        adherenceRate: 0,
        weeklyTrend: 'stable',
        consistentMeals: false
      };
    }

    const totals = logs.reduce((acc, log) => ({
      calories: acc.calories + log.totalNutrition.calories,
      protein: acc.protein + log.totalNutrition.protein,
      carbs: acc.carbs + log.totalNutrition.carbs,
      fat: acc.fat + log.totalNutrition.fat,
      adherence: acc.adherence + log.adherenceScore
    }), { calories: 0, protein: 0, carbs: 0, fat: 0, adherence: 0 });

    const averages = {
      calories: totals.calories / logs.length,
      protein: totals.protein / logs.length,
      carbs: totals.carbs / logs.length,
      fat: totals.fat / logs.length,
      adherence: totals.adherence / logs.length
    };

    const trend = this.calculateTrend(logs.map(log => log.totalNutrition.calories));
    const consistentMeals = this.checkMealConsistency(logs);

    return {
      averageCalories: averages.calories,
      averageProtein: averages.protein,
      averageCarbs: averages.carbs,
      averageFat: averages.fat,
      adherenceRate: averages.adherence,
      weeklyTrend: trend,
      consistentMeals
    };
  }

  private calculateTrend(values: number[]): 'increasing' | 'decreasing' | 'stable' {
    if (values.length < 2) return 'stable';
    
    const slope = values.reduce((acc, val, i) => {
      if (i === 0) return 0;
      return acc + (val - values[i - 1]);
    }, 0) / (values.length - 1);

    if (slope > 50) return 'increasing';
    if (slope < -50) return 'decreasing';
    return 'stable';
  }

  private checkMealConsistency(logs: NutritionLog[]): boolean {
    const mealCounts = logs.map(log => log.meals.length);
    const avgMealCount = mealCounts.reduce((a, b) => a + b, 0) / mealCounts.length;
    const variance = mealCounts.reduce((acc, count) => 
      acc + Math.pow(count - avgMealCount, 2), 0) / mealCounts.length;
    
    return variance < 1; // Less than 1 meal variance indicates consistency
  }

  private async getTodayLog(): Promise<NutritionLog | null> {
    const user = auth.currentUser;
    if (!user) throw new Error('User not authenticated');

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);

    const logsRef = collection(db, 'nutritionLogs');
    const q = query(
      logsRef,
      where('userId', '==', user.uid),
      where('date', '>=', today),
      where('date', '<', tomorrow),
      limit(1)
    );

    const querySnapshot = await getDocs(q);
    return querySnapshot.empty ? null : querySnapshot.docs[0].data() as NutritionLog;
  }

  private async updateNutritionLog(log: NutritionLog): Promise<void> {
    const logRef = ref(rtdb, `nutritionLogs/${log.userId}/${log.date.toISOString()}`);
    await set(logRef, log);
  }

  async checkWaterIntakeReminder(): Promise<boolean> {
    const todayLog = await this.getTodayLog();
    if (!todayLog) return true;

    const lastMeal = todayLog.meals[todayLog.meals.length - 1];
    if (!lastMeal) return true;

    const timeSinceLastMeal = Date.now() - lastMeal.time.getTime();
    return timeSinceLastMeal >= this.WATER_REMINDER_THRESHOLD;
  }
}