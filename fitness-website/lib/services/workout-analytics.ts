import * as tf from '@tensorflow/tfjs';
import { WorkoutSession, PerRepDetail } from '../workout-data-service';

interface ProgressionPrediction {
  expectedImprovement: number;
  plateauRisk: number;
  recommendedIntensity: number;
  suggestedAdjustments: string[];
}

interface PerformanceMetrics {
  technicalScore: number;
  consistencyScore: number;
  enduranceScore: number;
  strengthScore: number;
}

export class WorkoutAnalytics {
  private progressionModel: tf.LayersModel | null = null;
  private performanceModel: tf.LayersModel | null = null;

  constructor() {
    this.initializeModels();
  }

  private async initializeModels() {
    // Create progression prediction model
    this.progressionModel = tf.sequential({
      layers: [
        tf.layers.dense({ inputShape: [10], units: 64, activation: 'relu' }),
        tf.layers.dropout({ rate: 0.3 }),
        tf.layers.dense({ units: 32, activation: 'relu' }),
        tf.layers.dense({ units: 4, activation: 'sigmoid' })
      ]
    });

    // Create performance analysis model
    this.performanceModel = tf.sequential({
      layers: [
        tf.layers.lstm({ inputShape: [null, 8], units: 64, returnSequences: true }),
        tf.layers.lstm({ units: 32 }),
        tf.layers.dense({ units: 4, activation: 'sigmoid' })
      ]
    });

    await this.loadPretrainedWeights();
  }

  private async loadPretrainedWeights() {
    try {
      const progressionWeights = await fetch('/models/progression-weights.json');
      const performanceWeights = await fetch('/models/performance-weights.json');
      
      await this.progressionModel?.loadWeights(await progressionWeights.json());
      await this.performanceModel?.loadWeights(await performanceWeights.json());
    } catch (error) {
      console.error('Error loading model weights:', error);
    }
  }

  async predictProgression(
    historicalSessions: WorkoutSession[],
    currentPerformance: PerformanceMetrics
  ): Promise<ProgressionPrediction> {
    // Extract features from historical data
    const features = this.extractProgressionFeatures(historicalSessions, currentPerformance);
    
    // Make prediction
    const prediction = this.progressionModel?.predict(features) as tf.Tensor;
    const [expectedImprovement, plateauRisk, recommendedIntensity] = await prediction.data();

    // Generate adjustments based on predictions
    const adjustments = this.generateTrainingAdjustments(
      expectedImprovement,
      plateauRisk,
      recommendedIntensity,
      currentPerformance
    );

    return {
      expectedImprovement,
      plateauRisk,
      recommendedIntensity,
      suggestedAdjustments: adjustments
    };
  }

  private extractProgressionFeatures(
    sessions: WorkoutSession[],
    current: PerformanceMetrics
  ): tf.Tensor2D {
    const recentSessions = sessions.slice(-5);
    
    const features = [
      ...this.calculateTrends(recentSessions),
      current.technicalScore,
      current.consistencyScore,
      current.enduranceScore,
      current.strengthScore
    ];

    return tf.tensor2d([features]);
  }

  private calculateTrends(sessions: WorkoutSession[]): number[] {
    const trends = [];
    
    // Calculate rep count trend
    trends.push(this.calculateTrendSlope(sessions.map(s => s.totalReps)));
    
    // Calculate form improvement trend
    trends.push(this.calculateTrendSlope(sessions.map(s => s.averageFormScore)));
    
    // Calculate endurance trend (duration/rep)
    trends.push(this.calculateTrendSlope(
      sessions.map(s => s.duration / s.totalReps)
    ));
    
    return trends;
  }

  private calculateTrendSlope(values: number[]): number {
    const n = values.length;
    const indices = Array.from({ length: n }, (_, i) => i);
    
    const sumX = indices.reduce((a, b) => a + b, 0);
    const sumY = values.reduce((a, b) => a + b, 0);
    const sumXY = indices.reduce((sum, x, i) => sum + x * values[i], 0);
    const sumXX = indices.reduce((sum, x) => sum + x * x, 0);
    
    return (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX);
  }

  private generateTrainingAdjustments(
    expectedImprovement: number,
    plateauRisk: number,
    recommendedIntensity: number,
    performance: PerformanceMetrics
  ): string[] {
    const adjustments: string[] = [];

    if (plateauRisk > 0.7) {
      adjustments.push('Consider changing exercise variations to break through plateau');
      adjustments.push('Increase training intensity by 10-15%');
    }

    if (performance.technicalScore < 0.7) {
      adjustments.push('Focus on form refinement before increasing intensity');
    }

    if (performance.enduranceScore < 0.6) {
      adjustments.push('Add endurance-focused sessions with lower intensity and higher reps');
    }

    if (recommendedIntensity > 0.8) {
      adjustments.push('You\'re ready for advanced variations and increased resistance');
    }

    return adjustments;
  }

  async analyzePerformancePatterns(repDetails: PerRepDetail[]): Promise<{
    patterns: string[];
    recommendations: string[];
  }> {
    const features = this.extractPerformanceFeatures(repDetails);
    const prediction = this.performanceModel?.predict(features) as tf.Tensor;
    const performanceMetrics = await prediction.data();

    return this.interpretPerformancePatterns(performanceMetrics, repDetails);
  }

  private extractPerformanceFeatures(repDetails: PerRepDetail[]): tf.Tensor3D {
    const features = repDetails.map(rep => [
      rep.duration,
      rep.angles?.knee || 0,
      rep.angles?.hip || 0,
      rep.angles?.back || 0,
      rep.mistakes?.length || 0,
      this.calculateRepEfficiency(rep),
      this.calculateRepStability(rep),
      this.calculateRepPower(rep)
    ]);

    return tf.tensor3d([features]);
  }

  private calculateRepEfficiency(rep: PerRepDetail): number {
    // Complex efficiency calculation based on angles and duration
    return 1.0; // Placeholder
  }

  private calculateRepStability(rep: PerRepDetail): number {
    // Stability calculation based on angle variations
    return 1.0; // Placeholder
  }

  private calculateRepPower(rep: PerRepDetail): number {
    // Power output calculation based on movement speed and form
    return 1.0; // Placeholder
  }

  private interpretPerformancePatterns(metrics: Float32Array, repDetails: PerRepDetail[]): {
    patterns: string[];
    recommendations: string[];
  } {
    const patterns: string[] = [];
    const recommendations: string[] = [];

    // Analyze technique consistency
    const techniqueVariation = this.calculateTechniqueVariation(repDetails);
    if (techniqueVariation > 0.2) {
      patterns.push('Significant variation in exercise technique detected');
      recommendations.push('Focus on maintaining consistent form throughout the set');
    }

    // Analyze fatigue patterns
    const fatiguePattern = this.analyzeFatiguePattern(repDetails);
    if (fatiguePattern > 0.7) {
      patterns.push('Fatigue affecting form in later repetitions');
      recommendations.push('Consider breaking sets into smaller clusters');
    }

    // Analyze movement efficiency
    if (metrics[2] < 0.6) { // Efficiency metric
      patterns.push('Suboptimal movement efficiency detected');
      recommendations.push('Work on smoother transitions between movement phases');
    }

    return { patterns, recommendations };
  }

  private calculateTechniqueVariation(repDetails: PerRepDetail[]): number {
    // Calculate standard deviation of key angles across reps
    return 0.15; // Placeholder
  }

  private analyzeFatiguePattern(repDetails: PerRepDetail[]): number {
    // Analyze deterioration of form over time
    return 0.5; // Placeholder
  }
}