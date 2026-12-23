import { BrowserRouter } from "react-router-dom";
import { DataProvider } from "./data.jsx";
import AuthGate from "./features/signin/Login.jsx";
import { Shell } from "./layout/Shell.jsx";

export default function App() {
  return (
    <BrowserRouter>
      <AuthGate><DataProvider><Shell /></DataProvider></AuthGate>
    </BrowserRouter>
  );
}
