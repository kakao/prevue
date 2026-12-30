import { viewerGet } from '../shared/api/contract-http';
import { get } from '../runtime/api';
import { picture } from '../runtime/pictures';

export type AppInfo = { name?: string; icon?: boolean; iconUrl?: string; reveal?: boolean; prevue?: string };

export async function loadApp(): Promise<AppInfo> {
  try {
    const app: AppInfo = await (await get(viewerGet.app)).json();
    if (app.icon) app.iconUrl = await picture(viewerGet.icon);
    return app;
  } catch {
    return {};
  }
}
