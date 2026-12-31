import { fetchApp, iconPath } from '../runtime/api';
import { picture } from '../runtime/pictures';

export type AppInfo = { name?: string; icon?: boolean; iconUrl?: string; reveal?: boolean; prevue?: string };

export async function loadApp(): Promise<AppInfo> {
  try {
    const app: AppInfo = await (await fetchApp()).json();
    if (app.icon) app.iconUrl = await picture(iconPath);
    return app;
  } catch {
    return {};
  }
}
