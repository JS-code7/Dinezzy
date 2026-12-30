import fs from 'node:fs';
import path from 'node:path';

export interface ExpectedTripoAsset {
  menuItemSlug: string;
  dishName: string;
  filename: string;
  localPublicPath: string;
  recommendedPhysicalWidthM: number;
  recommendedScale: string;
  assetVersion: string;
}

/**
 * Registry of the three Tripo AI food models planned for the hackathon showcase.
 * NEVER claims a model exists or is AR-ready unless the actual file is present on disk
 * (or a verified Supabase Storage URL is stored in menu_item_models).
 */
export const EXPECTED_TRIPO_MODELS: readonly ExpectedTripoAsset[] = [
  {
    menuItemSlug: 'paneer-tikka',
    dishName: 'Paneer Tikka',
    filename: 'paneer-tikka.glb',
    localPublicPath: '/models/paneer-tikka.glb',
    recommendedPhysicalWidthM: 0.24,
    recommendedScale: '1 1 1',
    assetVersion: '1.0.0',
  },
  {
    menuItemSlug: 'margherita-pizza',
    dishName: 'Margherita Pizza',
    filename: 'margherita-pizza.glb',
    localPublicPath: '/models/margherita-pizza.glb',
    recommendedPhysicalWidthM: 0.30,
    recommendedScale: '1 1 1',
    assetVersion: '1.0.0',
  },
  {
    menuItemSlug: 'brownie-vanilla-ice-cream',
    dishName: 'Brownie with Vanilla Ice Cream',
    filename: 'brownie-vanilla-ice-cream.glb',
    localPublicPath: '/models/brownie-vanilla-ice-cream.glb',
    recommendedPhysicalWidthM: 0.18,
    recommendedScale: '1 1 1',
    assetVersion: '1.0.0',
  },
] as const;

export interface VerifiedLocalModelStatus extends ExpectedTripoAsset {
  existsLocally: boolean;
  fileSizeBytes: number | null;
  activeModelUrl: string | null;
  is3dEnabled: boolean;
  arEnabled: boolean;
  verificationStatus: 'verified' | 'missing';
}

export function inspectLocalTripoModels(
  modelsDir = path.join(process.cwd(), 'public', 'models'),
): VerifiedLocalModelStatus[] {
  return EXPECTED_TRIPO_MODELS.map((asset) => {
    const absolutePath = path.join(modelsDir, asset.filename);
    let existsLocally = false;
    let fileSizeBytes: number | null = null;

    try {
      const stat = fs.statSync(absolutePath);
      if (stat.isFile() && stat.size > 0) {
        existsLocally = true;
        fileSizeBytes = stat.size;
      }
    } catch {
      existsLocally = false;
      fileSizeBytes = null;
    }

    return {
      ...asset,
      existsLocally,
      fileSizeBytes,
      activeModelUrl: existsLocally ? asset.localPublicPath : null,
      is3dEnabled: existsLocally,
      arEnabled: existsLocally,
      verificationStatus: existsLocally ? 'verified' : 'missing',
    };
  });
}
