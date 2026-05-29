import type { QualificationInput, QualificationResult } from "../tasks/taskTypes.js";

export interface QualificationModelAdapter {
  qualifyTask(input: QualificationInput): Promise<QualificationResult>;
}

export class QualificationEngine {
  constructor(private readonly adapter: QualificationModelAdapter) {}

  qualifyTask(input: QualificationInput): Promise<QualificationResult> {
    return this.adapter.qualifyTask(input);
  }
}
