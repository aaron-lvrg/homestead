import { Eye, EyeSlash } from "@gravity-ui/icons";
import { Button } from "@heroui/react";
import { setLook, useLook } from "../hooks/useLook.js";

export function HideAmounts({ named }) {
  const { hide } = useLook();
  const Icon = hide ? EyeSlash : Eye;
  return (
    <Button isIconOnly={!named} size="sm" variant="ghost" className={named ? "" : "text-muted"} aria-label={hide ? "Show amounts" : "Hide amounts"} onPress={() => setLook({ hide: !hide })}>
      <Icon className="size-4" />{named && (hide ? "Show" : "Hide")}
    </Button>
  );
}
