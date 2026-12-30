import { ok } from '@/lib/api-response';
import { inspectLocalTripoModels } from '@/lib/model-assets';

export async function GET() {
  const models = inspectLocalTripoModels();
  const availableCount = models.filter((m) => m.existsLocally).length;

  return ok({
    totalExpected: models.length,
    availableLocallyCount: availableCount,
    note:
      availableCount === 0
        ? 'No Tripo .glb files found in public/models/ yet. 3D/AR controls remain honestly disabled until real .glb assets are placed locally or uploaded to Supabase Storage.'
        : `${availableCount} of ${models.length} Tripo .glb asset(s) detected locally in public/models/.`,
    models,
  });
}
