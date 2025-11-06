import * as tf from '@tensorflow/tfjs';
import '@tensorflow/tfjs-backend-webgl';
import '@mediapipe/pose';

interface JointAngles {
  hip: number;
  knee: number;
  ankle: number;
  shoulder: number;
  elbow: number;
  wrist: number;
  spine: number;
}

interface BiomechanicalMetrics {
  jointAngles: JointAngles;
  centerOfMass: {
    x: number;
    y: number;
    z: number;
  };
  forceVectors: {
    vertical: number;
    horizontal: number;
    resultant: number;
  };
  velocityMetrics: {
    peak: number;
    average: number;
    consistency: number;
  };
  stabilityMetrics: {
    overall: number;
    anteriorPosterior: number;
    medialLateral: number;
  };
  powerOutput: number;
  energyExpenditure: number;
}

interface BiomechanicalAnalysis {
  metrics: BiomechanicalMetrics;
  formAssessment: FormAssessment;
  recommendations: BiomechanicalRecommendations;
}

interface FormAssessment {
  overallScore: number;
  technicalErrors: TechnicalError[];
  compensationPatterns: CompensationPattern[];
  movementEfficiency: number;
}

interface TechnicalError {
  type: string;
  severity: number;
  affectedJoints: string[];
  correction: string;
}

interface CompensationPattern {
  pattern: string;
  primaryCause: string;
  secondaryEffects: string[];
  correctionStrategy: string;
}

interface BiomechanicalRecommendations {
  formCorrections: string[];
  loadManagement: string[];
  injuryPrevention: string[];
  performanceOptimization: string[];
}

export class BiomechanicalAnalyzer {
  private model: tf.GraphModel | null = null;
  private readonly modelPath = '/models/biomechanics-analyzer';
  private readonly samplingRate = 30; // frames per second

  constructor() {
    this.initializeModel();
  }

  private async initializeModel() {
    try {
      this.model = await tf.loadGraphModel(this.modelPath);
      
      // Warm up the model
      const dummyInput = tf.zeros([1, 17, 3]); // 17 keypoints, 3 coordinates each
      await this.model.predict(dummyInput) as tf.Tensor;
      dummyInput.dispose();
    } catch (error) {
      console.error('Error initializing biomechanical model:', error);
      throw new Error('Failed to initialize biomechanical analysis model');
    }
  }

  async analyzeBiomechanics(
    poseKeypoints: number[][],
    exerciseType: string,
    userWeight: number
  ): Promise<BiomechanicalAnalysis> {
    const input = tf.tensor3d([poseKeypoints]);
    const predictions = await this.model?.predict(input) as tf.Tensor;
    const rawMetrics = await predictions.array();
    input.dispose();
    predictions.dispose();

    const metrics = this.processRawMetrics(rawMetrics[0], userWeight);
    const formAssessment = this.assessForm(metrics, exerciseType);
    const recommendations = this.generateRecommendations(metrics, formAssessment);

    return {
      metrics,
      formAssessment,
      recommendations
    };
  }

  private processRawMetrics(rawMetrics: number[], userWeight: number): BiomechanicalMetrics {
    return {
      jointAngles: this.calculateJointAngles(rawMetrics.slice(0, 7)),
      centerOfMass: this.calculateCenterOfMass(rawMetrics.slice(7, 10)),
      forceVectors: this.calculateForceVectors(rawMetrics.slice(10, 13), userWeight),
      velocityMetrics: this.calculateVelocityMetrics(rawMetrics.slice(13, 16)),
      stabilityMetrics: this.calculateStabilityMetrics(rawMetrics.slice(16, 19)),
      powerOutput: this.calculatePowerOutput(rawMetrics[19], userWeight),
      energyExpenditure: this.calculateEnergyExpenditure(rawMetrics[20], userWeight)
    };
  }

  private calculateJointAngles(angles: number[]): JointAngles {
    return {
      hip: angles[0],
      knee: angles[1],
      ankle: angles[2],
      shoulder: angles[3],
      elbow: angles[4],
      wrist: angles[5],
      spine: angles[6]
    };
  }

  private calculateCenterOfMass(comData: number[]): { x: number; y: number; z: number } {
    return {
      x: comData[0],
      y: comData[1],
      z: comData[2]
    };
  }

  private calculateForceVectors(
    forces: number[],
    userWeight: number
  ): { vertical: number; horizontal: number; resultant: number } {
    const gravity = 9.81;
    const weightForce = userWeight * gravity;

    return {
      vertical: forces[0] * weightForce,
      horizontal: forces[1] * weightForce,
      resultant: forces[2] * weightForce
    };
  }

  private calculateVelocityMetrics(
    velocities: number[]
  ): { peak: number; average: number; consistency: number } {
    return {
      peak: velocities[0],
      average: velocities[1],
      consistency: velocities[2]
    };
  }

  private calculateStabilityMetrics(
    stability: number[]
  ): { overall: number; anteriorPosterior: number; medialLateral: number } {
    return {
      overall: stability[0],
      anteriorPosterior: stability[1],
      medialLateral: stability[2]
    };
  }

  private calculatePowerOutput(rawPower: number, userWeight: number): number {
    return rawPower * userWeight * 9.81; // Power in Watts
  }

  private calculateEnergyExpenditure(rawEnergy: number, userWeight: number): number {
    return rawEnergy * userWeight; // Energy in kCal
  }

  private assessForm(metrics: BiomechanicalMetrics, exerciseType: string): FormAssessment {
    const technicalErrors = this.detectTechnicalErrors(metrics, exerciseType);
    const compensationPatterns = this.detectCompensationPatterns(metrics);
    const movementEfficiency = this.calculateMovementEfficiency(metrics);
    
    const overallScore = this.calculateOverallScore(
      technicalErrors,
      compensationPatterns,
      movementEfficiency
    );

    return {
      overallScore,
      technicalErrors,
      compensationPatterns,
      movementEfficiency
    };
  }

  private detectTechnicalErrors(
    metrics: BiomechanicalMetrics,
    exerciseType: string
  ): TechnicalError[] {
    const errors: TechnicalError[] = [];

    // Check joint angles against exercise-specific ideal ranges
    this.checkJointAngles(metrics.jointAngles, exerciseType, errors);
    
    // Check movement symmetry
    this.checkMovementSymmetry(metrics, errors);
    
    // Check stability metrics
    this.checkStability(metrics.stabilityMetrics, errors);

    return errors;
  }

  private checkJointAngles(angles: JointAngles, exerciseType: string, errors: TechnicalError[]) {
    const idealRanges = this.getIdealJointRanges(exerciseType);
    
    for (const [joint, range] of Object.entries(idealRanges)) {
      const angle = angles[joint as keyof JointAngles];
      if (angle < range.min || angle > range.max) {
        errors.push({
          type: \`\${joint}_angle_deviation\`,
          severity: this.calculateAngleDeviationSeverity(angle, range),
          affectedJoints: [joint],
          correction: this.getJointCorrection(joint, angle, range)
        });
      }
    }
  }

  private getIdealJointRanges(exerciseType: string): Record<string, { min: number; max: number }> {
    // Exercise-specific ideal joint angles
    const ranges: Record<string, { min: number; max: number }> = {
      squat: {
        knee: { min: 90, max: 100 },
        hip: { min: 80, max: 100 },
        ankle: { min: 70, max: 90 }
      },
      pushup: {
        elbow: { min: 85, max: 100 },
        shoulder: { min: 80, max: 100 },
        spine: { min: 170, max: 180 }
      }
    };

    return ranges[exerciseType] || {};
  }

  private calculateAngleDeviationSeverity(
    actual: number,
    ideal: { min: number; max: number }
  ): number {
    const midpoint = (ideal.max + ideal.min) / 2;
    const deviation = Math.abs(actual - midpoint);
    const range = (ideal.max - ideal.min) / 2;
    
    return Math.min(1, deviation / range);
  }

  private getJointCorrection(
    joint: string,
    angle: number,
    ideal: { min: number; max: number }
  ): string {
    const midpoint = (ideal.max + ideal.min) / 2;
    if (angle < ideal.min) {
      return \`Increase \${joint} angle by \${Math.round(ideal.min - angle)} degrees\`;
    } else {
      return \`Decrease \${joint} angle by \${Math.round(angle - ideal.max)} degrees\`;
    }
  }

  private checkMovementSymmetry(metrics: BiomechanicalMetrics, errors: TechnicalError[]) {
    // Implementation for movement symmetry analysis
  }

  private checkStability(
    stability: BiomechanicalMetrics['stabilityMetrics'],
    errors: TechnicalError[]
  ) {
    if (stability.overall < 0.7) {
      errors.push({
        type: 'stability_issue',
        severity: 1 - stability.overall,
        affectedJoints: ['core', 'lower_back'],
        correction: 'Focus on core engagement and maintain proper alignment'
      });
    }
  }

  private detectCompensationPatterns(metrics: BiomechanicalMetrics): CompensationPattern[] {
    const patterns: CompensationPattern[] = [];
    
    // Check for common compensation patterns
    this.checkHipShift(metrics, patterns);
    this.checkKneeValgus(metrics, patterns);
    this.checkSpinalFlexion(metrics, patterns);

    return patterns;
  }

  private checkHipShift(metrics: BiomechanicalMetrics, patterns: CompensationPattern[]) {
    if (Math.abs(metrics.centerOfMass.x) > 0.1) {
      patterns.push({
        pattern: 'lateral_hip_shift',
        primaryCause: 'hip_stability_weakness',
        secondaryEffects: ['knee_stress', 'lower_back_compensation'],
        correctionStrategy: 'Focus on hip stability exercises and equal weight distribution'
      });
    }
  }

  private checkKneeValgus(metrics: BiomechanicalMetrics, patterns: CompensationPattern[]) {
    // Implementation for knee valgus detection
  }

  private checkSpinalFlexion(metrics: BiomechanicalMetrics, patterns: CompensationPattern[]) {
    // Implementation for spinal flexion analysis
  }

  private calculateMovementEfficiency(metrics: BiomechanicalMetrics): number {
    const powerEfficiency = metrics.powerOutput / (metrics.energyExpenditure * 4184); // Convert kCal to Joules
    const stabilityFactor = metrics.stabilityMetrics.overall;
    const velocityConsistency = metrics.velocityMetrics.consistency;

    return (powerEfficiency + stabilityFactor + velocityConsistency) / 3;
  }

  private calculateOverallScore(
    errors: TechnicalError[],
    patterns: CompensationPattern[],
    efficiency: number
  ): number {
    const errorDeduction = errors.reduce((sum, error) => sum + error.severity, 0) * 0.3;
    const patternDeduction = patterns.length * 0.1;
    const baseScore = efficiency * 100;

    return Math.max(0, Math.min(100, baseScore - errorDeduction - patternDeduction));
  }

  private generateRecommendations(
    metrics: BiomechanicalMetrics,
    assessment: FormAssessment
  ): BiomechanicalRecommendations {
    return {
      formCorrections: this.generateFormCorrections(assessment),
      loadManagement: this.generateLoadManagement(metrics, assessment),
      injuryPrevention: this.generateInjuryPrevention(metrics, assessment),
      performanceOptimization: this.generatePerformanceOptimization(metrics, assessment)
    };
  }

  private generateFormCorrections(assessment: FormAssessment): string[] {
    return assessment.technicalErrors.map(error => error.correction);
  }

  private generateLoadManagement(
    metrics: BiomechanicalMetrics,
    assessment: FormAssessment
  ): string[] {
    const recommendations: string[] = [];

    if (assessment.overallScore < 70) {
      recommendations.push('Reduce load until form improves');
    }

    if (metrics.powerOutput < metrics.energyExpenditure * 100) {
      recommendations.push('Consider adjusting resistance to optimize power output');
    }

    return recommendations;
  }

  private generateInjuryPrevention(
    metrics: BiomechanicalMetrics,
    assessment: FormAssessment
  ): string[] {
    const recommendations: string[] = [];

    if (metrics.stabilityMetrics.overall < 0.6) {
      recommendations.push('Focus on core stability exercises');
    }

    assessment.compensationPatterns.forEach(pattern => {
      recommendations.push(pattern.correctionStrategy);
    });

    return recommendations;
  }

  private generatePerformanceOptimization(
    metrics: BiomechanicalMetrics,
    assessment: FormAssessment
  ): string[] {
    const recommendations: string[] = [];

    if (metrics.velocityMetrics.consistency < 0.7) {
      recommendations.push('Work on movement tempo control');
    }

    if (assessment.movementEfficiency < 0.8) {
      recommendations.push('Focus on technique refinement to improve efficiency');
    }

    return recommendations;
  }
}