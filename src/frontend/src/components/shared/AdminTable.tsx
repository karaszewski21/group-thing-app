import { Box, Table } from "@chakra-ui/react";
import type { ReactNode } from "react";

/** The bordered admin overview table: a header row of `columns` over the
 * caller's `Table.Row`s, with a footer line below; scrolls sideways when
 * the columns do not fit. */
export function AdminTable({
  columns,
  children,
  footer,
}: {
  columns: string[];
  children: ReactNode;
  footer: ReactNode;
}) {
  return (
    <Box borderRadius="24px" border="1px solid" borderColor="#ece5da" overflow="hidden" bg="white">
      <Box overflowX="auto">
        <Table.Root size="md">
          <Table.Header>
            <Table.Row>
              {columns.map((column) => (
                <Table.ColumnHeader
                  key={column}
                  fontSize="11.5px"
                  fontWeight="800"
                  color="#5c7069"
                  bg="#f6f1e8"
                  whiteSpace="nowrap"
                  textTransform="uppercase"
                  letterSpacing="0.05em"
                >
                  {column}
                </Table.ColumnHeader>
              ))}
            </Table.Row>
          </Table.Header>
          <Table.Body>{children}</Table.Body>
        </Table.Root>
      </Box>
      <Box px="16px" py="12px" fontSize="13px" color="#5c7069" borderTop="1px solid" borderColor="#ece5da">
        {footer}
      </Box>
    </Box>
  );
}
