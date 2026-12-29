// The athlete profile, for a rider who gave it a tab.
import { NumbersPage } from "../../ui/page";
import { Tabbed } from "../../ui/tabbed";

export default function ProfileTab() {
  return <Tabbed><NumbersPage name="profile" title="Athlete profile" side="" tab /></Tabbed>;
}
