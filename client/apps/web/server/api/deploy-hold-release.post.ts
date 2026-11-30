import type { DeployHoldReleased } from "#shared/types";

// The deployment's hold let go by hand. The panel asks first, with what the hold waits for and what letting it go
// does in front of him, so the press arrives here meaning it. bmo-job keeps a hold on a queue, not a hold of a
// deployment, and a caller other than the deployment can stand one too; so the release lets go the one hold the panel
// shows as the deployment's — its queue and its key name it — and leaves every other hold standing, instead of
// emptying each queue's holds whole and releasing holds that are no part of the deployment.
export default defineEventHandler(async (event): Promise<DeployHoldReleased> => {
  await requireUserSession(event);

  const held = await readDeployHold();

  if (held !== null) {
    await jobCall(job().DELETE("/queues/{queueName}/holds/{holdId}", {
      params: { path: { queueName: held.queueName, holdId: held.hold.id } }
    }));
  }

  return { ok: true, queue: null } satisfies DeployHoldReleased;
});
