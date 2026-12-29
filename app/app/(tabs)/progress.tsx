// Fitness, weekly load and the rider's numbers.
import { NumbersPage } from "../../ui/page";
import { Tabbed } from "../../ui/tabbed";

export default function Progress() {
  return <Tabbed><NumbersPage name="progress" title="Progress" tab /></Tabbed>;
}
