"use client"

import { useState, useEffect } from "react"
import { Activity, Calendar, TrendingUp, Award, Clock, BarChart3, Flame, Dumbbell } from "lucide-react"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Progress } from "@/components/ui/progress"
import { Button } from "@/components/ui/button"
import { auth, db } from "@/firebase-config"
import { doc, getDoc } from "firebase/firestore"
import { useRouter } from "next/navigation"
import { getWorkoutStats, WorkoutStats, getRecentWorkouts, WorkoutSession } from "@/lib/workout-data-service"
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, CartesianGrid, Legend } from "recharts"

export default function ProfileDashboard() {
  const [userData, setUserData] = useState<any>({
    displayName: "",
    workoutsCompleted: 0,
    caloriesBurned: 0,
    streak: 0,
    weeklyGoal: 5,
    calorieGoal: 2500,
    weightLoss: 0,
  })

  const [allWorkoutStats, setAllWorkoutStats] = useState<WorkoutStats | null>(null)
  const [pushupStats, setPushupStats] = useState<WorkoutStats | null>(null)
  const [squatStats, setSquatStats] = useState<WorkoutStats | null>(null)
  const [recentWorkouts, setRecentWorkouts] = useState<WorkoutSession[]>([])
  const [loading, setLoading] = useState(true)
  const router = useRouter()

  useEffect(() => {
    const user = auth.currentUser
    if (!user) {
      router.push("/login")
      return
    }

    const fetchData = async () => {
      try {
        // Fetch user profile data
        const userDocRef = doc(db, "users", user.uid)
        const userDoc = await getDoc(userDocRef)

        if (userDoc.exists()) {
          setUserData({
            displayName: user.displayName || "",
            ...userDoc.data(),
          })
        }

        // Fetch workout statistics
        const [allStats, pushStats, squatStatsData, workouts] = await Promise.all([
          getWorkoutStats(), // All workouts
          getWorkoutStats('pushup'),
          getWorkoutStats('squat'),
          getRecentWorkouts(7) // Last 7 workouts
        ])

        setAllWorkoutStats(allStats)
        setPushupStats(pushStats)
        setSquatStats(squatStatsData)
        setRecentWorkouts(workouts)
      } catch (error) {
        console.error("Error fetching data:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [router])

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-primary"></div>
      </div>
    )
  }

  // Prepare chart data
  const chartData = recentWorkouts.reverse().map((workout, index) => ({
    name: `W${index + 1}`,
    date: new Date(workout.date).toLocaleDateString(),
    reps: workout.totalReps,
    calories: workout.caloriesBurned,
    formScore: workout.averageFormScore,
  }))

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Welcome Section */}
      <Card className="border-2 border-primary/20">
        <CardHeader className="pb-2 p-4 sm:p-6">
          <CardTitle className="text-lg sm:text-xl">Welcome back, {userData.displayName}!</CardTitle>
          <CardDescription className="text-sm">Here's your fitness summary</CardDescription>
        </CardHeader>
      </Card>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-2 border-primary/20">
          <CardHeader className="pb-2 p-4">
            <CardTitle className="text-sm font-medium">Total Workouts</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold">{allWorkoutStats?.totalWorkouts || 0}</div>
            <div className="text-xs text-muted-foreground">All time sessions</div>
          </CardContent>
        </Card>

        <Card className="border-2 border-primary/20">
          <CardHeader className="pb-2 p-4">
            <CardTitle className="text-sm font-medium">Total Reps</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold">{allWorkoutStats?.totalReps || 0}</div>
            <div className="text-xs text-muted-foreground">Push-ups & Squats</div>
          </CardContent>
        </Card>

        <Card className="border-2 border-primary/20">
          <CardHeader className="pb-2 p-4">
            <CardTitle className="text-sm font-medium">Calories Burned</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold">{allWorkoutStats?.totalCalories || 0}</div>
            <div className="text-xs text-muted-foreground">Total burned</div>
          </CardContent>
        </Card>

        <Card className="border-2 border-primary/20">
          <CardHeader className="pb-2 p-4">
            <CardTitle className="text-sm font-medium">Form Accuracy</CardTitle>
          </CardHeader>
          <CardContent className="p-4 pt-0">
            <div className="text-2xl font-bold">
              {allWorkoutStats 
                ? Math.round((allWorkoutStats.correctPostures / (allWorkoutStats.correctPostures + allWorkoutStats.incorrectPostures || 1)) * 100)
                : 0}%
            </div>
            <div className="text-xs text-muted-foreground">Correct posture rate</div>
          </CardContent>
        </Card>
      </div>

      {/* Workout Type Breakdown */}
      <Tabs defaultValue="all" className="space-y-4">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="all">All Workouts</TabsTrigger>
          <TabsTrigger value="pushup">Push-ups</TabsTrigger>
          <TabsTrigger value="squat">Squats</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card>
              <CardHeader>
                <CardTitle>Recent Performance</CardTitle>
                <CardDescription>Last 7 workout sessions</CardDescription>
              </CardHeader>
              <CardContent>
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Legend />
                      <Line type="monotone" dataKey="reps" stroke="#8884d8" name="Reps" />
                      <Line type="monotone" dataKey="formScore" stroke="#82ca9d" name="Form %" />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    No workout data yet. Start exercising!
                  </div>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle>Calories Over Time</CardTitle>
                <CardDescription>Calories burned per session</CardDescription>
              </CardHeader>
              <CardContent>
                {chartData.length > 0 ? (
                  <ResponsiveContainer width="100%" height={250}>
                    <LineChart data={chartData}>
                      <CartesianGrid strokeDasharray="3 3" />
                      <XAxis dataKey="name" />
                      <YAxis />
                      <Tooltip />
                      <Line type="monotone" dataKey="calories" stroke="#ff7300" name="Calories" />
                    </LineChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="text-center py-8 text-muted-foreground">
                    No calorie data yet
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="pushup" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Total Push-ups</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-blue-600">{pushupStats?.totalReps || 0}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Sessions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{pushupStats?.totalWorkouts || 0}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Accuracy</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-green-600">
                  {pushupStats 
                    ? Math.round((pushupStats.correctPostures / (pushupStats.correctPostures + pushupStats.incorrectPostures || 1)) * 100)
                    : 0}%
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="squat" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Total Squats</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-purple-600">{squatStats?.totalReps || 0}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Sessions</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold">{squatStats?.totalWorkouts || 0}</div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm">Accuracy</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-3xl font-bold text-green-600">
                  {squatStats 
                    ? Math.round((squatStats.correctPostures / (squatStats.correctPostures + squatStats.incorrectPostures || 1)) * 100)
                    : 0}%
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      </Tabs>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Workouts</CardTitle>
          <CardDescription>Your latest exercise sessions</CardDescription>
        </CardHeader>
        <CardContent>
          {recentWorkouts.length > 0 ? (
            <div className="space-y-4">
              {recentWorkouts.reverse().slice(0, 5).map((workout, index) => (
                <div key={index} className="flex items-center justify-between p-3 border rounded-lg">
                  <div className="flex items-center gap-4">
                    <div className={`p-2 rounded-full ${workout.workoutType === 'pushup' ? 'bg-blue-100' : 'bg-purple-100'}`}>
                      <Dumbbell className={`h-5 w-5 ${workout.workoutType === 'pushup' ? 'text-blue-600' : 'text-purple-600'}`} />
                    </div>
                    <div>
                      <div className="font-medium capitalize">{workout.workoutType}s</div>
                      <div className="text-sm text-muted-foreground">
                        {new Date(workout.date).toLocaleDateString()} • {workout.totalReps} reps • {Math.round(workout.duration / 60)} min
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-semibold">{workout.caloriesBurned} cal</div>
                    <div className="text-sm text-green-600">{workout.averageFormScore}% form</div>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8">
              <Dumbbell className="h-12 w-12 mx-auto text-muted-foreground mb-4" />
              <p className="text-muted-foreground mb-4">No workouts recorded yet</p>
              <Button onClick={() => router.push("/workouts")}>Start Your First Workout</Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

