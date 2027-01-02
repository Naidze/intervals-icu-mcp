// Today, Plan, Coach or Progress over the tabs, for a rider who gave its tab to another page: wattsnext://page/progress
import { useLocalSearchParams } from "expo-router";
import { NumbersPage } from "../../ui/page";
import CoachScreen from "../(tabs)/coach";
import Today from "../(tabs)/index";
import PlanScreen from "../(tabs)/plan";

export default function Page() {
  const { name } = useLocalSearchParams<{ name: string }>();
  return name === "plan" ? (
    <PlanScreen />
  ) : name === "coach" ? (
    <CoachScreen alone />
  ) : name === "progress" ? (
    <NumbersPage name="progress" title="Progress" />
  ) : (
    <Today />
  );
}
