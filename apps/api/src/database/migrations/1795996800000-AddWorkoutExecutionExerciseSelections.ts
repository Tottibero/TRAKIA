import type { MigrationInterface, QueryRunner } from 'typeorm'

export class AddWorkoutExecutionExerciseSelections1795996800000 implements MigrationInterface {
  name = 'AddWorkoutExecutionExerciseSelections1795996800000'

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "workout_executions" ADD "exercise_selections" jsonb NOT NULL DEFAULT '[]'::jsonb`,
    )
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "workout_executions" DROP COLUMN "exercise_selections"')
  }
}
