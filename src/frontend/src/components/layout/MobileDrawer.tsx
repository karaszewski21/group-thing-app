import { DrawerBackdrop, DrawerBody, DrawerCloseTrigger, DrawerContent, DrawerPositioner, DrawerRoot } from "@chakra-ui/react";
import { AdminNav } from "./AdminNav";

interface MobileDrawerProps {
  open: boolean;
  onClose: () => void;
}

/** The admin menu on a phone: the same `AdminNav` sliding in from the left,
 * closed by any link, the backdrop or Esc. */
export function MobileDrawer({ open, onClose }: MobileDrawerProps) {
  return (
    <DrawerRoot
      open={open}
      onOpenChange={(details) => {
        if (!details.open) onClose();
      }}
      placement="start"
    >
      <DrawerBackdrop />
      <DrawerPositioner>
        <DrawerContent bg="#0b3c31" color="white" maxW="300px">
          <DrawerBody p="0">
            <AdminNav onNavigate={onClose} />
          </DrawerBody>
          <DrawerCloseTrigger color="white" aria-label="Zamknij menu" />
        </DrawerContent>
      </DrawerPositioner>
    </DrawerRoot>
  );
}
