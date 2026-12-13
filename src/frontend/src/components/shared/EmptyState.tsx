import { Box, Text } from "@chakra-ui/react";

interface EmptyStateProps {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <Box textAlign="center" py="56px" px="24px" bg="white" border="1px solid" borderColor="#ece5da" borderRadius="24px">
      {icon && (
        <Box color="#8a9a92" mb="16px">
          {icon}
        </Box>
      )}
      <Text fontSize="18px" fontWeight="800" fontFamily="heading" color="#1e2e27" mb="8px">
        {title}
      </Text>
      {description && (
        <Text fontSize="14px" color="#5c7069" mb="24px">
          {description}
        </Text>
      )}
      {action}
    </Box>
  );
}
