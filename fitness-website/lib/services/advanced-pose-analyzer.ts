import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-webgl';
import { PoseNetArchitecture } from '@tensorflow-models/posenet';

export interface BiomechanicsData {
  jointAngles: {
    knee: number;
    hip: number;
    ankle: number;
    shoulder: number;
    elbow: number;
    wrist: number;
  };
  momentum: {
    vertical: number;
    horizontal: number;
  };
  balance: {
    centerOfMass: { x: number; y: number };
    stabilityScore: number;
  };
  forceDistribution: {
    leftSide: number;
    rightSide: number;
  };
}

export class AdvancedPoseAnalyzer {
  private model: tf.LayersModel | null = null;
  private poseNet: PoseNetArchitecture | null = null;
  private readonly modelPath = '/models/exercise-form-analyzer';
  
  constructor() {
    this.initializeModels();
  }

  private async initializeModels() {
    try {
      // Load custom trained model for exercise form analysis
      this.model = await tf.loadLayersModel(this.modelPath);
      
      // Initialize PoseNet with high accuracy configuration
      this.poseNet = await tf.load({
        architecture: 'ResNet50',
        outputStride: 16,
        inputResolution: { width: 640, height: 480 },
        multiplier: 1.0,
        quantBytes: 4
      });
      
      // Warmup the model
      const dummyInput = tf.zeros([1, 17, 2]); // 17 keypoints, 2 coordinates each
      this.model.predict(dummyInput);
    } catch (error) {
      console.error('Error initializing ML models:', error);
      throw new Error('Failed to initialize ML models');
    }
  }

  async analyzeBiomechanics(imageData: ImageData): Promise<BiomechanicsData> {
    const pose = await this.poseNet?.estimateSinglePose(imageData);
    const keypoints = pose?.keypoints || [];

    // Convert keypoints to tensor
    const keypointsTensor = tf.tensor(this.preprocessKeypoints(keypoints));
    
    // Run biomechanics analysis
    const predictions = this.model?.predict(keypointsTensor) as tf.Tensor;
    const biomechanics = await this.postprocessPredictions(predictions);

    // Cleanup tensors
    keypointsTensor.dispose();
    predictions.dispose();

    return biomechanics;
  }

  private preprocessKeypoints(keypoints: any[]): number[][] {
    return keypoints.map(kp => [kp.position.x, kp.position.y]);
  }

  private async postprocessPredictions(predictions: tf.Tensor): Promise<BiomechanicsData> {
    const [angles, forces, balance] = await Promise.all([
      predictions.slice([0, 0], [1, 6]).data(),
      predictions.slice([0, 6], [1, 2]).data(),
      predictions.slice([0, 8], [1, 3]).data()
    ]);

    return {
      jointAngles: {
        knee: angles[0],
        hip: angles[1],
        ankle: angles[2],
        shoulder: angles[3],
        elbow: angles[4],
        wrist: angles[5]
      },
      momentum: {
        vertical: forces[0],
        horizontal: forces[1]
      },
      balance: {
        centerOfMass: { 
          x: balance[0],
          y: balance[1]
        },
        stabilityScore: balance[2]
      },
      forceDistribution: {
        leftSide: forces[0] / (forces[0] + forces[1]),
        rightSide: forces[1] / (forces[0] + forces[1])
      }
    };
  }

  async predictInjuryRisk(biomechanics: BiomechanicsData): Promise<{
    riskScore: number;
    recommendations: string[];
  }> {
    const inputFeatures = tf.tensor2d([
      [
        biomechanics.jointAngles.knee,
        biomechanics.jointAngles.hip,
        biomechanics.balance.stabilityScore,
        biomechanics.forceDistribution.leftSide
      ]
    ]);

    const riskPrediction = this.model?.predict(inputFeatures) as tf.Tensor;
    const riskScore = (await riskPrediction.data())[0];

    inputFeatures.dispose();
    riskPrediction.dispose();

    return {
      riskScore,
      recommendations: this.generateRecommendations(riskScore, biomechanics)
    };
  }

  private generateRecommendations(riskScore: number, biomechanics: BiomechanicsData): string[] {
    const recommendations: string[] = [];

    if (riskScore > 0.7) {
      recommendations.push('High risk detected! Consider reducing exercise intensity.');
    }

    if (biomechanics.balance.stabilityScore < 0.6) {
      recommendations.push('Focus on improving balance and stability.');
    }

    if (Math.abs(biomechanics.forceDistribution.leftSide - 0.5) > 0.15) {
      recommendations.push('Uneven force distribution detected. Work on maintaining symmetry.');
    }

    return recommendations;
  }

  async analyzeFormProgression(sessionData: BiomechanicsData[]): Promise<{
    improvementRate: number;
    fatigueIndex: number;
    consistencyScore: number;
  }> {
    const angles = sessionData.map(data => Object.values(data.jointAngles));
    const stability = sessionData.map(data => data.balance.stabilityScore);
    
    const anglesTensor = tf.tensor2d(angles);
    const stabilityTensor = tf.tensor1d(stability);

    // Calculate improvement rate using regression
    const improvementRate = await this.calculateImprovementRate(anglesTensor, stabilityTensor);
    
    // Calculate fatigue using exponential decay model
    const fatigueIndex = await this.calculateFatigueIndex(stabilityTensor);
    
    // Calculate consistency using standard deviation
    const consistencyScore = await this.calculateConsistencyScore(anglesTensor);

    anglesTensor.dispose();
    stabilityTensor.dispose();

    return {
      improvementRate,
      fatigueIndex,
      consistencyScore
    };
  }

  private async calculateImprovementRate(angles: tf.Tensor2D, stability: tf.Tensor1D): Promise<number> {
    const xAxis = tf.range(0, angles.shape[0]);
    const regression = tf.linearRegression(xAxis, stability);
    const slope = (await regression.weights.data())[0];
    return slope;
  }

  private async calculateFatigueIndex(stability: tf.Tensor1D): Promise<number> {
    const baseline = (await stability.slice(0, 5).mean().data())[0];
    const current = (await stability.slice(-5).mean().data())[0];
    return (baseline - current) / baseline;
  }

  private async calculateConsistencyScore(angles: tf.Tensor2D): Promise<number> {
    const stdDev = await angles.std().data();
    return 1 - Math.min(1, stdDev[0] / 45); // Normalize to 0-1 range
  }
}