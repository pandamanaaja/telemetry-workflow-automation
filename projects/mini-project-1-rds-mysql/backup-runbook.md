# Backup runbook

## Before enabling

- Confirm the instance is in the intended AWS account and region.
- Confirm TCP 3306 is restricted to the administration or application network.
- Store database passwords in AWS Secrets Manager.
- Record the owner, retention period, and restore-test schedule.

## Configure

Enable automated backups in the RDS maintenance and backup settings. Choose a low-traffic UTC window and use the shortest retention that meets the lab requirement. Production retention must follow the organization's recovery objectives.

## Verify

1. Confirm the backup status is enabled.
2. Confirm a recent recovery point exists.
3. Perform a restore test into a separate instance.
4. Validate the schema and sample query.
5. Record recovery time and delete the temporary restore instance.

## Cleanup

Delete the lab instance only after collecting the required evidence. Review snapshots and automated backups separately. Remove resources that are no longer needed and confirm billing remains within the intended budget.
