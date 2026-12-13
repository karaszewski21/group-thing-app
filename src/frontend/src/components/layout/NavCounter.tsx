import { Box } from "@chakra-ui/react";
import { pluralPl } from "../../utils/plural";

/** The red count after a nav label (the number of NEW chat reports), with the
 * Polish noun for screen readers. Renders nothing for zero. */
export function NavCounter({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <>
      {" "}
      <Box
        as="span"
        data-counter=""
        ml="auto"
        minW="20px"
        px="6px"
        borderRadius="999px"
        bg="red.600"
        color="white"
        fontSize="11px"
        fontWeight="700"
        lineHeight="20px"
        display="inline-flex"
        justifyContent="center"
      >
        {count}
        {" "}
        <span className="sr-only">{pluralPl(count, "nowe zgłoszenie", "nowe zgłoszenia", "nowych zgłoszeń")}</span>
      </Box>
    </>
  );
}
