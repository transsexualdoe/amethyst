import { PLUGINS_SCHEME } from '@shared/plugins';
import { protocol } from 'electron';
import { answerPluginRequest } from './protocol';
import type { Plugins } from './plugins';

/** For `registerSchemesAsPrivileged`, which has to run before the app is ready. */
export const pluginsScheme: Electron.CustomScheme = {
  scheme: PLUGINS_SCHEME,
  privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
};

/** Lets the app's own page load running plugins. Apple's web player has a session of its own, without this. */
export function servePlugins(plugins: Plugins, origin: string): void {
  protocol.handle(PLUGINS_SCHEME, (request) => answerPluginRequest(request, { find: (id) => plugins.running(id), origin }));
}
