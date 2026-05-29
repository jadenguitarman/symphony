import type { QualificationInput, QualificationResult } from "../tasks/taskTypes.js";
import type { DependencyInput, DependencyPlan, MergeInput, MergePlan, SplitInput, SplitPlan } from "./plannerTypes.js";

export interface QualificationModelAdapter {
  qualifyTask(input: QualificationInput): Promise<QualificationResult>;
  proposeSplit(input: SplitInput): Promise<SplitPlan>;
  proposeMerge(input: MergeInput): Promise<MergePlan>;
  proposeDependencies(input: DependencyInput): Promise<DependencyPlan>;
}

export class QualificationEngine {
  constructor(private readonly adapter: QualificationModelAdapter) {}

  qualifyTask(input: QualificationInput): Promise<QualificationResult> {
    return this.adapter.qualifyTask(input);
  }

  proposeSplit(input: SplitInput): Promise<SplitPlan> {
    return this.adapter.proposeSplit(input);
  }

  proposeMerge(input: MergeInput): Promise<MergePlan> {
    return this.adapter.proposeMerge(input);
  }

  proposeDependencies(input: DependencyInput): Promise<DependencyPlan> {
    return this.adapter.proposeDependencies(input);
  }
}
