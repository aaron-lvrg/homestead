import {
  BookOpen, Calendar, ChartColumn, ChartLine, CircleCheck, Comments, CreditCard, Flag, Flame, Gear, House, LayoutColumns3, Receipt,
  ShoppingBasket, SquareListUl, Wallet,
} from "@gravity-ui/icons";
import Accounts from "../features/accounts/Accounts.jsx";
import Debts from "../features/accounts/Debts.jsx";
import Ask from "../features/ask/Ask.jsx";
import Bills from "../features/bills/Bills.jsx";
import Budget from "../features/budget/Budget.jsx";
import Checkin from "../features/checkin/Checkin.jsx";
import Insights from "../features/insights/Insights.jsx";
import Lists from "../features/lists/Lists.jsx";
import { MealLibrary } from "../features/meals/MealLibrary.jsx";
import Meals from "../features/meals/Meals.jsx";
import { Shops } from "../features/meals/Shops.jsx";
import Planner from "../features/planner/Planner.jsx";
import Pots from "../features/pots/Pots.jsx";
import Routine from "../features/routine/Routine.jsx";
import Settings from "../features/settings/Settings.jsx";
import Today from "../features/today/Today.jsx";
import Todos from "../features/todos/Todos.jsx";

// Sidebar, and the same menu sliding in on phones. Sub-pages (child) show under the page above them: on desktop only while you're in that section.
export const NAV = [
  { to: "/", label: "Today", icon: House, el: Today, group: "" }, // on its own above the groups
  { to: "/ask", label: "Ask", icon: Comments, el: Ask, group: "", unlisted: true }, // not in the menu: its button is in the top bar once a model is set up
  { to: "/todos", label: "To-dos", icon: LayoutColumns3, el: Todos, group: "Home" },
  { to: "/routine", label: "Routine", icon: Flame, el: Routine, group: "Home" },
  { to: "/meals", label: "Food shop", icon: ShoppingBasket, el: Meals, group: "Home" },
  { to: "/meals/saved", label: "Your meals", icon: BookOpen, el: MealLibrary, child: true },
  { to: "/meals/shops", label: "Past shops", icon: Receipt, el: Shops, child: true },
  { to: "/budget", label: "Monthly budget", icon: Calendar, el: Budget, group: "Money" },
  { to: "/checkin", label: "Weekly check-in", icon: CircleCheck, el: Checkin, child: true },
  { to: "/bills", label: "Bills & subscriptions", icon: Receipt, el: Bills, child: true },
  { to: "/lists", label: "Budget lists", icon: SquareListUl, el: Lists, child: true },
  { to: "/insights", label: "Insights", icon: ChartColumn, el: Insights, group: "Money" },
  { to: "/accounts", label: "Net worth", icon: ChartLine, el: Accounts, group: "Grow" },
  { to: "/accounts/debts", label: "Debts", icon: CreditCard, el: Debts, child: true },
  { to: "/pots", label: "Savings pots", icon: Wallet, el: Pots, group: "Grow" },
  { to: "/planner", label: "Life planner", icon: Flag, el: Planner, group: "Grow" },
  { to: "/settings", label: "Settings", icon: Gear, el: Settings },
];
// each child's parent is the nearest top-level item above it, and it shares that item's group
NAV.forEach((n, i) => { if (n.child) { const p = NAV.slice(0, i).findLast((x) => !x.child); n.parent = p.to; n.group = p.group; } });
export const GROUPS = ["", "Home", "Money", "Grow"];
