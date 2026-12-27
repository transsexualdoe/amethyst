import { usePlugins } from '@/app/stores';
import { PluginContent } from '@/components/plugins/plugin-content';
import { Page, PageHeader } from '@/components/shell/page';
import { Centered } from '@/components/ui/centered';

/** A page that a plugin added to the sidebar. */
export function PluginView({ id }: { id: string }) {
  const page = usePlugins((state) => state.pages.find(({ key }) => key === id));
  if (!page) {
    return (
      <Centered>
        <p className="m-auto text-dim">This page is from a plugin that is not running.</p>
      </Centered>
    );
  }
  return (
    <Page label={page.name}>
      <PageHeader title={page.name} />
      <div className="px-7">
        <PluginContent render={page.render} />
      </div>
    </Page>
  );
}
