import { useData } from "../../data.jsx";

export const DEFAULT_NAME = "Stead";
export const useAssistantName = () => useData().setting("assistant-name", null) || DEFAULT_NAME;
