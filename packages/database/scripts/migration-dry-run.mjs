import { migrationPlan } from './migration-support.mjs';

const plan = migrationPlan();
process.stdout.write(
  `${JSON.stringify(
    {
      mode: 'OFFLINE_DRY_RUN',
      databaseConnectionPerformed: false,
      requiredMigrationTag: plan.required.requiredMigrationTag,
      requiredMigrationTimestamp: plan.required.requiredMigrationTimestamp,
      orderedMigrations: plan.entries,
    },
    null,
    2,
  )}\n`,
);
