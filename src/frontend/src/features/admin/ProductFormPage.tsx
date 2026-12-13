import {
  Box,
  Button,
  Flex,
  Grid,
  Input,
  Text,
  Textarea,
} from "@chakra-ui/react";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { Link, useAppNavigate, useAppParams } from "../../routing/navigation";
import { getProduct, createProduct, updateProduct } from "../../api/products";
import { serverMessageOr } from "../../api/problem";
import { CategoryTreePicker } from "../../components/shared/CategoryTreePicker";
import { CATEGORIES_KEY } from "../../hooks/useCategories";
import { PhotoPlaceholder } from "../../components/shared/Icons";
import { isValidImageUrl } from "../../utils/url";
import { PrimaryButton } from "../../components/shared/PrimaryButton";
import { AdminBackLink } from "./AdminBackLink";
import { AdminPageHeader } from "./AdminPageHeader";

const labelStyle: React.CSSProperties = {
  fontSize: "14px",
  fontWeight: 600,
  color: "#1e2e27",
  display: "block",
  marginBottom: "6px",
};

const CATEGORY_LABEL_ID = "product-category-label";
const CATEGORY_ERROR_ID = "product-category-error";

export function ProductFormPage() {
  const { id } = useAppParams<{ id: string }>();
  const navigate = useAppNavigate();
  const queryClient = useQueryClient();
  const isEdit = Boolean(id);

  const [name, setName] = useState("");
  const [sku, setSku] = useState("");
  const [categoryId, setCategoryId] = useState<string>("");
  const [description, setDescription] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadingData, setLoadingData] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [categoryMissing, setCategoryMissing] = useState(false);

  const loadData = useCallback(async () => {
    setLoadingData(true);
    try {
      if (id) {
        const product = await getProduct(id);
        setName(product.name);
        setSku(product.sku);
        setCategoryId(product.category_id);
        setDescription(product.description ?? "");
        setPhotoUrl(product.photo_url ?? "");
      }
    } catch {
      setError("Nie udało się wczytać danych.");
    } finally {
      setLoadingData(false);
    }
  }, [id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!categoryId) {
      setCategoryMissing(true);
      return;
    }
    setLoading(true);
    setError(null);
    const payload = {
      name,
      sku,
      category_id: categoryId,
      description: description || undefined,
      photo_url: photoUrl || undefined,
    };
    try {
      if (isEdit && id) {
        await updateProduct(id, payload);
      } else {
        await createProduct(payload);
      }
      // A product write changes `product_count`, which the cached category tree shows.
      await queryClient.invalidateQueries({ queryKey: CATEGORIES_KEY });
      navigate("/admin/products");
    } catch (err) {
      setError(serverMessageOr(err, "Nie udało się zapisać rzeczy."));
    } finally {
      setLoading(false);
    }
  }

  if (loadingData) {
    return <Text color="#5c7069">Ładowanie…</Text>;
  }

  return (
    <Box maxW="800px">
      <Box mb="24px">
        <AdminPageHeader
          before={<AdminBackLink to="/admin/products" label="Rzeczy" />}
          title={isEdit ? "Edytuj rzecz" : "Nowa rzecz"}
        />
      </Box>

      <Box as="form" onSubmit={handleSubmit} bg="white" border="1px solid" borderColor="#ece5da" borderRadius="24px" p="32px">
        <Grid templateColumns={{ base: "1fr", md: "1fr 1fr" }} gap="20px">
          <Box>
            <label htmlFor="product-name" style={labelStyle}>
              Nazwa <Text as="span" color="#b23b3b">*</Text>
            </label>
            <Input
              id="product-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="np. Rowerek biegowy"
              required
            />
          </Box>

          <Box>
            <label htmlFor="product-sku" style={labelStyle}>
              SKU <Text as="span" color="#b23b3b">*</Text>
            </label>
            <Input
              id="product-sku"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="np. ROW-001"
              required
            />
            <Text fontSize="12px" color="#8a9a92" mt="6px">
              Unikalny kod rzeczy w katalogu
            </Text>
          </Box>

          <Box>
            <span id={CATEGORY_LABEL_ID} style={labelStyle}>
              Kategoria <Text as="span" color="#b23b3b">*</Text>
            </span>
            <CategoryTreePicker
              labelledBy={CATEGORY_LABEL_ID}
              value={categoryId}
              onChange={(next) => {
                setCategoryId(next ?? "");
                setCategoryMissing(false);
              }}
              placeholder="Wybierz kategorię…"
              aria-invalid={categoryMissing}
              aria-describedby={categoryMissing ? CATEGORY_ERROR_ID : undefined}
            />
            {categoryMissing && (
              <Text id={CATEGORY_ERROR_ID} role="alert" fontSize="12px" color="#b23b3b" mt="6px">
                Wybierz kategorię.
              </Text>
            )}
          </Box>

          <Box gridColumn={{ base: "1", md: "1 / -1" }}>
            <label htmlFor="product-description" style={labelStyle}>
              Opis
            </label>
            <Textarea
              id="product-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Opisz rzecz…"
              rows={4}
            />
          </Box>

          <Box gridColumn={{ base: "1", md: "1 / -1" }}>
            <label htmlFor="product-photo-url" style={labelStyle}>
              Adres zdjęcia
            </label>
            <Input
              id="product-photo-url"
              type="url"
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="https://example.com/image.jpg"
            />
            <Text fontSize="12px" color="#8a9a92" mt="6px">
              Zewnętrzny adres URL zdjęcia rzeczy
            </Text>
            <Box mt="8px">
              {isValidImageUrl(photoUrl) ? (
                <Box
                  w="120px"
                  h="120px"
                  borderRadius="24px"
                  overflow="hidden"
                  border="1px solid"
                  borderColor="#ece5da"
                >
                  <img src={photoUrl} alt="Podgląd zdjęcia" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                </Box>
              ) : (
                <Flex
                  w="120px"
                  h="120px"
                  border="2px dashed"
                  borderColor="#ece5da"
                  borderRadius="24px"
                  align="center"
                  justify="center"
                  direction="column"
                  gap="8px"
                  color="#8a9a92"
                  fontSize="11px"
                  textAlign="center"
                  p="8px"
                >
                  <PhotoPlaceholder size={32} />
                  <span>Podgląd zdjęcia</span>
                </Flex>
              )}
            </Box>
          </Box>
        </Grid>

        {error && (
          <Box role="alert" mt="16px" p="12px" bg="#f6e4e2" borderRadius="12px" fontSize="13px" color="#b23b3b">
            {error}
          </Box>
        )}

        <Flex justify="flex-end" gap="12px" mt="28px" pt="20px" borderTop="1px solid" borderColor="#f6f1e8">
          <Button asChild variant="outline">
            <Link to="/admin/products">Anuluj</Link>
          </Button>
          <PrimaryButton type="submit" loading={loading}>
            Zapisz rzecz
          </PrimaryButton>
        </Flex>
      </Box>
    </Box>
  );
}
