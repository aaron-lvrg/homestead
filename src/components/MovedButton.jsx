import { CircleCheck } from "@gravity-ui/icons";
import { Button } from "@heroui/react";

// what: who or where the money is for, so a screen reader can tell a list of these apart
export const MovedButton = ({ what, onPress }) => (
  <Button size="sm" variant="secondary" className="shrink-0" aria-label={`I've moved it: ${what}`} onPress={onPress}>
    <CircleCheck className="size-4" />I've moved it
  </Button>
);
