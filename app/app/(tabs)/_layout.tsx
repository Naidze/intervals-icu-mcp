// The pages with the tab bar under them: every page of the app is one, whether it has a tab of its own or is under More.
import { Tabs, usePathname, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { onMore } from "../../lib/more";
import { useLoadTabs } from "../../lib/plan";
import { PAGES, placeOf } from "../../lib/tabs";
import { useTheme } from "../../theme";
import { TabBar } from "../../ui/bar";
import { More } from "../../ui/more";

const pageOf = (file: string) => Object.keys(PAGES).find((p) => PAGES[p].file === file) || "";

export default function Layout() {
  const t = useTheme(), router = useRouter(), path = usePathname(), [more, setMore] = useState(false), [at, setAt] = useState("/");
  useLoadTabs();
  useEffect(() => onMore(() => setMore(true)), []);
  // A tapped notification or link opens its page under the sheet.
  useEffect(() => setMore(false), [path]);
  return (
    <>
      <Tabs backBehavior="history" screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: t.bg } }} tabBar={({ state }) => <Bar at={pageOf(state.routes[state.index].name)} tell={setAt} onPick={(p) => router.navigate(placeOf(p))} onMore={() => setMore(true)} />}>
        {[...Object.values(PAGES).map((p) => p.file), "more"].map((file) => <Tabs.Screen key={file} name={file} />)}
      </Tabs>
      <More open={more} at={at} onClose={() => setMore(false)} />
    </>
  );
}
function Bar({ tell, ...bar }: Parameters<typeof TabBar>[0] & { tell: (at: string) => void }) {
  useEffect(() => tell(bar.at), [bar.at]);
  return <TabBar {...bar} />;
}
