import type { AppInfo } from '../components/ProjectHeader';
import { get } from '../runtime/api';
import { picture } from '../runtime/pictures';

export async function loadApp(): Promise<AppInfo> {
  try {
    const app: AppInfo = await (await get('/app.json')).json();
    if (app.icon) app.iconUrl = await picture('/app-icon.png');
    return app;
  } catch {
    return {};
  }
}
