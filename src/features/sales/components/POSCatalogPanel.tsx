import {
  Box,
  Paper,
  Typography,
  Grid,
  Chip,
  InputAdornment,
  TextField,
  IconButton,
  Tooltip,
  alpha,
  Collapse,
  Alert,
  Skeleton,
} from "@mui/material";
import {
  Search,
  ClipboardList,
  Plus,
  Filter,
  LayoutGrid,
  List as ListIcon,
  ShoppingBag,
  Barcode,
  Calendar,
  Clock,
  ArrowRight,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import dayjs from "dayjs";
import { useState, useEffect } from "react";
import { getCoatTypeLabel } from "../../../utils/formatCoatType";
import type { CoatType, Pet } from "../../pets/types";
import type { Appointment } from "../../appointments/types";
import type { Client } from "../../clients/types";
import type { Service } from "../../tenant_services/types";
import type { Product } from "../../products/types";
import type { Package } from "../../packages/types";
import type { DaycarePackage } from "../../daycare/types";
import type { Comanda } from "../schemas";
import { getCompatiblePetsForPackage, getCompatiblePetsForService } from "../../../utils/serviceMatcher";
import { Button } from "../../../components/Button/Button";
import ProductPhotosPreviewModal from "../../products/ProductPhotosPreviewModal";

type CatalogTab = "appointments" | "products" | "services" | "packages" | null;

interface POSCatalogPanelProps {
  activeTab: CatalogTab;
  searchTerm: string;
  viewMode: "grid" | "list";
  isLoading: boolean;
  products: Product[];
  services: Service[];
  packages: Package[];
  daycarePackages?: DaycarePackage[];
  appointments?: Appointment[];
  daycareComandas?: Comanda[];
  getAppointmentPrice?: (apt: Appointment) => number;
  onPullAppointment?: (apt: Appointment) => void;
  onPullComanda?: (comanda: Comanda) => void;
  onTabChange: (tab: CatalogTab) => void;
  onSearchChange: (term: string) => void;
  onViewModeChange: (mode: "grid" | "list") => void;
  lowStockProducts: Product[];
  lowStockExpanded: boolean;
  onLowStockToggle: () => void;
  onAddItem: (
    item: { id: number; name: string; price_cents?: number; quantity?: number; is_daycare_package?: boolean },
    type: "product" | "service" | "package"
  ) => void;
  selectedClient?: Client | null;
  clientPets?: Pet[];
  showAllPackages?: boolean;
  onToggleShowAllPackages?: () => void;
  totalPackagesCount?: number;
  compatiblePackagesCount?: number;
  showAllServices?: boolean;
  onToggleShowAllServices?: () => void;
  totalServicesCount?: number;
  compatibleServicesCount?: number;
}

const POSSkeleton = ({ viewMode }: { viewMode: "grid" | "list" }) => (
  <Grid container spacing={2}>
    {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
      <Grid
        size={viewMode === "grid" ? { xs: 6, sm: 6, md: 6, lg: 4, xl: 3 } : { xs: 12 }}
        key={i}
      >
        <Paper
          elevation={0}
          sx={{
            p: 2,
            borderRadius: 3,
            border: "1px solid",
            borderColor: "divider",
            height: viewMode === "grid" ? 160 : 64,
            display: "flex",
            flexDirection: viewMode === "grid" ? "column" : "row",
            gap: 1,
          }}
        >
          <Skeleton
            variant="rectangular"
            width={viewMode === "grid" ? 40 : 32}
            height={viewMode === "grid" ? 40 : 32}
            sx={{ borderRadius: 1.5 }}
          />
          <Box sx={{ flex: 1, overflow: "hidden" }}>
            <Skeleton width="80%" height={24} />
            <Skeleton width="40%" height={20} />
          </Box>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              mt: viewMode === "grid" ? "auto" : 0,
              minWidth: viewMode === "grid" ? "auto" : 80,
            }}
          >
            <Skeleton width={60} height={28} />
            <Skeleton variant="circular" width={28} height={28} />
          </Box>
        </Paper>
      </Grid>
    ))}
  </Grid>
);

const ViewModeToggle = ({
  viewMode,
  onChange,
}: {
  viewMode: "grid" | "list";
  onChange: (mode: "grid" | "list") => void;
}) => (
  <Box
    sx={{
      bgcolor: "background.paper",
      borderRadius: 2,
      p: 0.5,
      display: "flex",
      border: "1px solid",
      borderColor: "divider",
    }}
  >
    <Tooltip title="Vista em Grade">
      <IconButton
        size="small"
        onClick={() => onChange("grid")}
        color={viewMode === "grid" ? "primary" : "inherit"}
        sx={{
          borderRadius: 1.5,
          bgcolor: viewMode === "grid" ? alpha("#1976d2", 0.08) : "transparent",
        }}
      >
        <LayoutGrid size={18} />
      </IconButton>
    </Tooltip>
    <Tooltip title="Vista em Lista">
      <IconButton
        size="small"
        onClick={() => onChange("list")}
        color={viewMode === "list" ? "primary" : "inherit"}
        sx={{
          borderRadius: 1.5,
          bgcolor: viewMode === "list" ? alpha("#1976d2", 0.08) : "transparent",
        }}
      >
        <ListIcon size={18} />
      </IconButton>
    </Tooltip>
  </Box>
);

export default function POSCatalogPanel({
  activeTab,
  searchTerm,
  viewMode,
  isLoading,
  products,
  services,
  packages,
  daycarePackages = [],
  onTabChange,
  onSearchChange,
  onViewModeChange,
  onAddItem,
  appointments = [],
  daycareComandas = [],
  getAppointmentPrice,
  onPullAppointment,
  onPullComanda,
  lowStockProducts,
  lowStockExpanded,
  onLowStockToggle,
  selectedClient,
  clientPets = [],
  showAllPackages = false,
  onToggleShowAllPackages,
  totalPackagesCount,
  compatiblePackagesCount,
  showAllServices = false,
  onToggleShowAllServices,
  totalServicesCount,
  compatibleServicesCount,
}: POSCatalogPanelProps) {
  const [productLimit, setProductLimit] = useState(24);
  const [previewProduct, setPreviewProduct] = useState<Product | null>(null);
  const [packageCategory, setPackageCategory] = useState<"grooming" | "daycare">("grooming");
  const [appointmentCategory, setAppointmentCategory] = useState<"grooming" | "daycare">("grooming");

  const activeClientPets = clientPets.filter((p) => !p.is_deceased);
  const hasClientWithPets = Boolean(selectedClient && activeClientPets.length > 0);

  useEffect(() => {
    setProductLimit(24);
  }, [activeTab, searchTerm]);

  const tabs: { id: CatalogTab; label: string; icon: React.ReactNode }[] = [
    ...(selectedClient ? [] : [{ id: "appointments" as const, label: "Agendamentos", icon: <Calendar size={20} /> }]),
    { id: "products", label: "Produtos", icon: <Barcode size={20} /> },
    { id: "services", label: "Serviços", icon: <ClipboardList size={20} /> },
    { id: "packages", label: "Pacotes", icon: <ShoppingBag size={20} /> },
  ];

  // Derived state for the catalog
  const activeTabConfig = tabs.find((t) => t.id === activeTab);

  const renderProduct = (product: Product) => {
    const primaryPhoto = product.photos?.find((p) => p.is_primary) || product.photos?.[0];

    return (
      <Grid
        size={viewMode === "grid" ? { xs: 6, sm: 6, md: 6, lg: 4, xl: 3 } : { xs: 12 }}
        key={`prod-${product.id}`}
      >
        {viewMode === "grid" ? (
          <Paper
            elevation={0}
            onClick={() => onAddItem(product, "product")}
            sx={{
              p: 2, borderRadius: 3, cursor: "pointer", height: "100%",
              display: "flex", flexDirection: "column", position: "relative",
              transition: "all 0.2s ease-in-out", border: "1px solid",
              borderColor: "divider", bgcolor: "background.paper",
              "&:hover": {
                borderColor: "primary.main",
                "& .add-btn": { bgcolor: "primary.main", color: "white" },
              },
            }}
          >
            <Box sx={{ mb: 1.5, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
              {primaryPhoto ? (
                <Tooltip title="Clique para ampliar foto e ver galeria">
                  <Box
                    component="img"
                    src={primaryPhoto.photo_url}
                    alt={product.name}
                    loading="lazy"
                    decoding="async"
                    onClick={(e) => {
                      e.stopPropagation();
                      setPreviewProduct(product);
                    }}
                    sx={{
                      width: 48,
                      height: 48,
                      borderRadius: 2,
                      objectFit: "cover",
                      border: "1.5px solid",
                      borderColor: "divider",
                      bgcolor: "grey.100",
                      flexShrink: 0,
                      cursor: "zoom-in",
                      transition: "all 0.2s ease",
                      "&:hover": {
                        transform: "scale(1.08)",
                        borderColor: "primary.main",
                        boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
                      },
                    }}
                  />
                </Tooltip>
              ) : (
                <Box sx={{ width: 40, height: 40, borderRadius: 2, bgcolor: alpha("#1976d2", 0.08), display: "flex", alignItems: "center", justifyContent: "center", color: "primary.main" }}>
                  <Barcode size={18} />
                </Box>
              )}
              <Chip label={`${product.quantity} ${product.unit || "UN"}`} size="small" sx={{ fontSize: "0.65rem", height: 20, bgcolor: "action.hover", fontWeight: 700 }} />
            </Box>
            <Typography variant="body2" sx={{ fontWeight: 700, mb: 1, color: "text.primary", lineClamp: 2 }}>
              {product.name}
            </Typography>
            <Box sx={{ mt: "auto", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "primary.main" }}>
                R$ {((product.price_cents || (product as any).price || 0) / 100).toFixed(2)}
                <Typography component="span" variant="caption" color="text.primary" sx={{ fontWeight: 600, ml: 0.25 }}>
                  /{product.unit?.toLowerCase() || "un"}
                </Typography>
              </Typography>
              <Box className="add-btn" sx={{ width: 28, height: 28, borderRadius: "50%", border: "1.5px solid", borderColor: "primary.main", display: "flex", alignItems: "center", justifyContent: "center", transition: "all 0.2s" }}>
                <Plus size={18} />
              </Box>
            </Box>
          </Paper>
        ) : (
          <Paper
            elevation={0}
            onClick={() => onAddItem(product, "product")}
            sx={{ p: 1.5, borderRadius: 2, cursor: "pointer", display: "flex", alignItems: "center", gap: 2, transition: "all 0.2s", border: "1px solid", borderColor: "divider", bgcolor: "background.paper", "&:hover": { borderColor: "primary.main" } }}
          >
            {primaryPhoto ? (
              <Tooltip title="Clique para ampliar foto">
                <Box
                  component="img"
                  src={primaryPhoto.photo_url}
                  alt={product.name}
                  loading="lazy"
                  decoding="async"
                  onClick={(e) => {
                    e.stopPropagation();
                    setPreviewProduct(product);
                  }}
                  sx={{
                    width: 38,
                    height: 38,
                    borderRadius: 1.5,
                    objectFit: "cover",
                    border: "1.5px solid",
                    borderColor: "divider",
                    bgcolor: "grey.100",
                    flexShrink: 0,
                    cursor: "zoom-in",
                    transition: "all 0.15s ease",
                    "&:hover": {
                      transform: "scale(1.1)",
                      borderColor: "primary.main",
                    },
                  }}
                />
              </Tooltip>
            ) : (
              <Box sx={{ width: 32, height: 32, borderRadius: 1, bgcolor: alpha("#1976d2", 0.08), display: "flex", alignItems: "center", justifyContent: "center", color: "primary.main", flexShrink: 0 }}>
                <Barcode size={18} />
              </Box>
            )}
            <Typography variant="body2" sx={{ fontWeight: 700, flexGrow: 1 }}>{product.name}</Typography>
            <Chip label={`${product.quantity} ${product.unit || "UN"}`} size="small" sx={{ fontSize: "0.65rem", height: 18, fontWeight: 700 }} />
            <Typography variant="body2" sx={{ fontWeight: 800, color: "primary.main", minWidth: 80, textAlign: "right" }}>
              R$ {((product.price_cents || (product as any).price || 0) / 100).toFixed(2)}
              <Typography component="span" variant="caption" color="text.primary" sx={{ fontWeight: 600, ml: 0.25 }}>/{product.unit?.toLowerCase() || "un"}</Typography>
            </Typography>
            <IconButton size="small" color="primary"><Plus size={18} /></IconButton>
          </Paper>
        )}
      </Grid>
    );
  };

  const renderAppointment = (apt: Appointment) => {
    const isToday = dayjs(apt.scheduled_at).isSame(dayjs(), "day");
    const price = getAppointmentPrice ? getAppointmentPrice(apt) : 0;
    const aptServices = [
      ...new Set(
        apt.items.flatMap((i) =>
          i.services
            .filter((s) => !s.is_package_covered)
            .map((s) => s.name)
        )
      ),
    ];
    const pets = [...new Set(apt.items.map((i) => i.pet.name))];

    return (
      <Paper
        key={apt.id}
        elevation={0}
        onClick={() => onPullAppointment && onPullAppointment(apt)}
        sx={{
          display: "flex", alignItems: "center", gap: 2, p: 2, mb: 1.5,
          border: "1px solid", borderColor: "divider", borderRadius: 3,
          bgcolor: "background.paper", cursor: "pointer", transition: "all 0.18s ease",
          "&:hover": { borderColor: "primary.main", bgcolor: (theme) => alpha(theme.palette.primary.main, 0.03) },
        }}
      >
        <Box
          sx={{
            width: 48, height: 48, borderRadius: 2,
            bgcolor: isToday ? (theme) => alpha(theme.palette.primary.main, 0.1) : "action.hover",
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
            flexShrink: 0, color: isToday ? "primary.main" : "text.primary",
          }}
        >
          {isToday ? (
            <>
              <Clock size={14} />
              <Typography variant="caption" sx={{ fontWeight: 800, fontSize: "0.6rem", mt: 0.25 }}>HOJE</Typography>
            </>
          ) : (
            <>
              <Typography variant="caption" sx={{ fontWeight: 800, lineHeight: 1.2, fontSize: "0.75rem" }}>{dayjs(apt.scheduled_at).format("DD")}</Typography>
              <Typography variant="caption" sx={{ fontWeight: 600, fontSize: "0.6rem", opacity: 0.7 }}>{dayjs(apt.scheduled_at).format("MMM").toUpperCase()}</Typography>
            </>
          )}
        </Box>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.4 }}>
            <Typography variant="body1" sx={{ fontWeight: 800, color: "text.primary", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              {apt.client.name}
            </Typography>
            {isToday && (
              <Chip label={dayjs(apt.scheduled_at).format("HH:mm")} size="small" color="primary" variant="outlined" sx={{ height: 20, fontSize: "0.6rem", fontWeight: 800 }} />
            )}
          </Box>
          <Typography variant="caption" sx={{ color: "text.primary", fontWeight: 500, display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {pets.join(", ")}
            {aptServices.length > 0 && ` • ${aptServices.join(", ")}`}
          </Typography>
        </Box>
        <Box sx={{ textAlign: "right", display: "flex", flexDirection: "column", alignItems: "flex-end" }}>
          {price > 0 && (
            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "success.main" }}>
              R$ {(price / 100).toFixed(2)}
            </Typography>
          )}
          <ArrowRight size={18} className="arrow-icon" style={{ opacity: 0.4 }} />
        </Box>
      </Paper>
    );
  };

  return (
    <Box sx={{ display: "flex", flexDirection: "column", gap: { xs: 1, sm: 2 }, height: { xs: "auto", lg: "100%" }, width: "100%" }}>
      {/* Tab Cards */}
      <Grid container spacing={{ xs: 1, sm: 1.5 }}>
        {tabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <Grid size={selectedClient ? { xs: 4, sm: 4 } : { xs: 6, sm: 3 }} key={tab.id}>
              <Paper
                elevation={0}
                onClick={() => {
                  onTabChange(isActive ? null : tab.id);
                  onSearchChange("");
                }}
                sx={{
                  p: { xs: 1, sm: 1.5 },
                  borderRadius: 2,
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: { xs: 0.75, sm: 1 },
                  border: "2px solid",
                  borderColor: isActive ? "primary.main" : "divider",
                  bgcolor: isActive ? alpha("#1976d2", 0.04) : "background.paper",
                  transition: "all 0.2s ease",
                  "&:hover": {
                    borderColor: "primary.main",
                    bgcolor: alpha("#1976d2", 0.04),
                  },
                }}
              >
                <Box
                  sx={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    color: isActive ? "primary.main" : "text.primary",
                  }}
                >
                  {tab.icon}
                </Box>
                <Typography
                  variant="body2"
                  sx={{
                    fontWeight: 800,
                    fontSize: { xs: "0.8rem", sm: "0.875rem" },
                    color: isActive ? "primary.main" : "text.primary",
                  }}
                  noWrap
                >
                  {tab.label}
                </Typography>
              </Paper>
            </Grid>
          );
        })}
      </Grid>

      {/* Search Bar */}
      <TextField
        fullWidth
        size="small"
        placeholder={
          activeTabConfig
            ? `Pesquisar ${activeTabConfig.label.toLowerCase()}...`
            : "Pesquisar produtos, serviços..."
        }
        value={searchTerm}
        onChange={(e) => {
          const val = e.target.value;
          onSearchChange(val);
          if (val.trim().length > 0 && activeTab === null) {
            onTabChange("products");
          }
        }}
        autoFocus
        InputProps={{
          startAdornment: (
            <InputAdornment position="start">
              <Search size={18} color="gray" />
            </InputAdornment>
          ),
          sx: { borderRadius: 3, bgcolor: "background.paper" },
        }}
      />

      {/* Low Stock Alert */}
      {/* Main Scrollable Container */}
      <Box 
        onScroll={(e) => {
          const target = e.target as HTMLElement;
          if (target.scrollHeight - target.scrollTop <= target.clientHeight + 100) {
            setProductLimit(prev => {
              const maxCurrent = 
                activeTab === "appointments" ? (appointments?.length || 0) :
                activeTab === "products" ? products.length :
                activeTab === "services" ? services.length :
                activeTab === "packages" ? packages.length : 0;
              if (prev < maxCurrent) {
                return prev + 24;
              }
              return prev;
            });
          }
        }}
        sx={{
          flexGrow: 1,
          minHeight: { xs: "auto", lg: 0 },
          overflowY: { xs: "visible", lg: "auto" },
          pr: { xs: 0, lg: 1 },
          display: "flex",
          flexDirection: "column",
          gap: 2,
          "&::-webkit-scrollbar": { width: 6 },
          "&::-webkit-scrollbar-thumb": { backgroundColor: "rgba(0,0,0,0.1)", borderRadius: 4 },
        }}
      >
        {/* Null Tab Neutral State */}
        {activeTab === null && (
          <Paper
            elevation={0}
            sx={{
              p: 4,
              textAlign: "center",
              border: "1px dashed",
              borderColor: "divider",
              borderRadius: 3,
              bgcolor: "background.paper",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              my: 2,
            }}
          >
            <ShoppingBag size={36} style={{ opacity: 0.25, marginBottom: 8 }} />
            <Typography variant="body1" sx={{ fontWeight: 700, color: "text.primary" }}>
              Nenhuma categoria selecionada
            </Typography>
            <Typography variant="body2" sx={{ color: "text.primary", opacity: 0.65, mt: 0.5, maxWidth: 360 }}>
              Selecione <strong>Produtos</strong>, <strong>Serviços</strong> ou <strong>Pacotes</strong> acima para buscar itens adicionais.
            </Typography>
          </Paper>
        )}
        {/* Low Stock Alert */}
        {lowStockProducts.length > 0 && activeTab === "products" && (
          <Alert
            severity="warning"
            onClick={onLowStockToggle}
            action={
              <IconButton size="small" onClick={(e) => { e.stopPropagation(); onLowStockToggle(); }}>
                {lowStockExpanded ? <ChevronUp size={22} /> : <ChevronDown size={22} />}
              </IconButton>
            }
            sx={{ borderRadius: 2, cursor: "pointer", flexShrink: 0 }}
          >
            <Typography variant="body2" sx={{ fontWeight: 700 }}>
              {lowStockProducts.length} produto
              {lowStockProducts.length > 1 ? "s" : ""} com estoque baixo
            </Typography>
            <Collapse in={lowStockExpanded}>
              <Box sx={{ mt: 0.5 }}>
                {lowStockProducts.map((p) => (
                  <Typography key={p.id} variant="body2" color="text.primary">
                    {p.name} ({p.quantity} un)
                  </Typography>
                ))}
              </Box>
            </Collapse>
          </Alert>
        )}

        {/* Appointments Tab */}
      {activeTab === "appointments" && (
        isLoading ? (
          <POSSkeleton viewMode="list" />
        ) : (
          <Box>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 2 }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
                <Typography variant="overline" sx={{ fontWeight: 800, color: "primary.main", display: "block" }}>
                  {searchTerm
                    ? `Resultados para "${searchTerm}"`
                    : appointmentCategory === "grooming"
                    ? "Agendamentos Pendentes (Banho & Tosa)"
                    : "Pendências de Creche / Hotel"}
                </Typography>

                {/* Seletor de Categoria de Agendamentos */}
                <Box
                  sx={{
                    bgcolor: "background.paper",
                    borderRadius: 2,
                    p: 0.4,
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 0.5,
                    border: "1px solid",
                    borderColor: "divider",
                  }}
                >
                  <Button
                    size="small"
                    variant={appointmentCategory === "grooming" ? "contained" : "text"}
                    onClick={() => setAppointmentCategory("grooming")}
                    sx={{
                      fontSize: "0.72rem",
                      py: 0.4,
                      px: 1.25,
                      minWidth: "auto",
                      borderRadius: 1.5,
                      textTransform: "none",
                      fontWeight: 700,
                      boxShadow: "none",
                      color: appointmentCategory === "grooming" ? "white" : "text.secondary",
                      "&:hover": { boxShadow: "none" },
                    }}
                  >
                    Banho & Tosa ({appointments.length})
                  </Button>
                  <Button
                    size="small"
                    variant={appointmentCategory === "daycare" ? "contained" : "text"}
                    onClick={() => setAppointmentCategory("daycare")}
                    sx={{
                      fontSize: "0.72rem",
                      py: 0.4,
                      px: 1.25,
                      minWidth: "auto",
                      borderRadius: 1.5,
                      textTransform: "none",
                      fontWeight: 700,
                      boxShadow: "none",
                      color: appointmentCategory === "daycare" ? "white" : "text.secondary",
                      "&:hover": { boxShadow: "none" },
                    }}
                  >
                    Creche / Hotel ({daycareComandas.length})
                  </Button>
                </Box>
              </Box>
            </Box>

            {appointmentCategory === "grooming" ? (
              appointments.length === 0 ? (
                <Paper elevation={0} sx={{ p: 4, textAlign: "center", border: "1px solid", borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
                  <Calendar size={36} style={{ opacity: 0.2, marginBottom: 8 }} />
                  <Typography variant="body1" sx={{ fontWeight: 600, color: "text.primary" }}>
                    {searchTerm ? "Nenhum resultado encontrado" : "Nenhuma pendência"}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.primary", mt: 0.5 }}>
                    {searchTerm ? "Tente buscar por outro nome" : "Agendamentos finalizados aparecerão aqui"}
                  </Typography>
                </Paper>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column" }}>
                  {appointments.slice(0, productLimit).map(renderAppointment)}
                </Box>
              )
            ) : daycareComandas.length === 0 ? (
              <Paper elevation={0} sx={{ p: 4, textAlign: "center", border: "1px solid", borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
                <Calendar size={36} style={{ opacity: 0.2, marginBottom: 8 }} />
                <Typography variant="body1" sx={{ fontWeight: 600, color: "text.primary" }}>
                  {searchTerm ? "Nenhum resultado encontrado" : "Nenhuma pendência de Creche / Hotel"}
                </Typography>
                <Typography variant="body2" sx={{ color: "text.primary", mt: 0.5 }}>
                  {searchTerm
                    ? "Tente buscar por outro nome"
                    : "Pacotes e diárias agendados na Creche aparecerão aqui"}
                </Typography>
              </Paper>
            ) : (
              <Box sx={{ display: "flex", flexDirection: "column" }}>
                {daycareComandas.slice(0, productLimit).map((cmd) => {
                  const refDate = cmd.updated_at || cmd.created_at;
                  const isToday = dayjs(refDate).isSame(dayjs(), "day");
                  const activeItems = (cmd.items || []).filter(
                    (i) => !i.status || i.status === "active"
                  );
                  const daycareItems = activeItems.filter((i) =>
                    i.name?.toLowerCase().includes("creche")
                  );
                  const displayItems = daycareItems.length > 0 ? daycareItems : activeItems;
                  const effectiveTotal =
                    activeItems.length > 0
                      ? Math.max(
                          0,
                          activeItems.reduce((acc, i) => acc + (i.subtotal || 0), 0) -
                            (cmd.discount_amount || 0)
                        )
                      : cmd.total_amount;
                  const clientName = cmd.client?.name || "Cliente";

                  return (
                    <Paper
                      key={`daycare-cmd-${cmd.id}`}
                      elevation={0}
                      onClick={() => onPullComanda && onPullComanda(cmd)}
                      sx={{
                        display: "flex",
                        alignItems: "center",
                        gap: 2,
                        p: 2,
                        mb: 1.5,
                        border: "1px solid",
                        borderColor: "divider",
                        borderRadius: 3,
                        bgcolor: "background.paper",
                        cursor: "pointer",
                        transition: "all 0.18s ease",
                        "&:hover": {
                          borderColor: "primary.main",
                          bgcolor: (theme) => alpha(theme.palette.primary.main, 0.03),
                        },
                      }}
                    >
                      <Box
                        sx={{
                          width: 48,
                          height: 48,
                          borderRadius: 2,
                          bgcolor: isToday
                            ? (theme) => alpha(theme.palette.primary.main, 0.1)
                            : "action.hover",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "center",
                          justifyContent: "center",
                          flexShrink: 0,
                          color: isToday ? "primary.main" : "text.primary",
                        }}
                      >
                        {isToday ? (
                          <>
                            <Clock size={14} />
                            <Typography
                              variant="caption"
                              sx={{ fontWeight: 800, fontSize: "0.6rem", mt: 0.25 }}
                            >
                              HOJE
                            </Typography>
                          </>
                        ) : (
                          <>
                            <Typography
                              variant="caption"
                              sx={{ fontWeight: 800, lineHeight: 1.2, fontSize: "0.75rem" }}
                            >
                              {dayjs(refDate).format("DD")}
                            </Typography>
                            <Typography
                              variant="caption"
                              sx={{ fontWeight: 600, fontSize: "0.6rem", opacity: 0.7 }}
                            >
                              {dayjs(refDate).format("MMM").toUpperCase()}
                            </Typography>
                          </>
                        )}
                      </Box>

                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.4 }}>
                          <Typography
                            variant="body1"
                            sx={{
                              fontWeight: 800,
                              color: "text.primary",
                              whiteSpace: "nowrap",
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                            }}
                          >
                            {clientName}
                          </Typography>
                          <Chip
                            label="CRECHE"
                            size="small"
                            color="primary"
                            variant="outlined"
                            sx={{ height: 20, fontSize: "0.6rem", fontWeight: 800 }}
                          />
                        </Box>
                        <Typography
                          variant="caption"
                          sx={{
                            color: "text.primary",
                            fontWeight: 500,
                            display: "block",
                            whiteSpace: "nowrap",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                          }}
                        >
                          {displayItems.map((i) => i.name).join(" • ")}
                        </Typography>
                      </Box>

                      <Box
                        sx={{
                          textAlign: "right",
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-end",
                        }}
                      >
                        {effectiveTotal > 0 && (
                          <Typography
                            variant="subtitle2"
                            sx={{ fontWeight: 800, color: "success.main" }}
                          >
                            R$ {effectiveTotal.toFixed(2)}
                          </Typography>
                        )}
                        <ArrowRight size={18} className="arrow-icon" style={{ opacity: 0.4 }} />
                      </Box>
                    </Paper>
                  );
                })}
              </Box>
            )}
          </Box>
        )
      )}

      {/* Products Tab */}
      {activeTab === "products" && (
        isLoading ? (
          <POSSkeleton viewMode={viewMode} />
        ) : products.length > 0 ? (
          <Box>
            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mb: 2 }}>
              <Typography variant="overline" sx={{ fontWeight: 800, color: "primary.main", display: "block" }}>
                {searchTerm ? `Resultados para "${searchTerm}"` : "Produtos"}
              </Typography>
              <ViewModeToggle viewMode={viewMode} onChange={onViewModeChange} />
            </Box>
            <Box>
              <Grid container spacing={viewMode === "grid" ? 2 : 1}>
                {products.slice(0, productLimit).map(renderProduct)}
              </Grid>
            </Box>
          </Box>
        ) : (
          <Box sx={{ textAlign: "center", mt: 10 }}>
            <Filter size={64} style={{ opacity: 0.2, marginBottom: 16 }} />
            <Typography variant="h6" color="text.primary">Nenhum produto encontrado</Typography>
            <Typography variant="body2" color="text.primary">Tente mudar sua busca</Typography>
          </Box>
        )
      )}

      {/* Services Tab */}
      {activeTab === "services" && (
        isLoading ? (
          <POSSkeleton viewMode={viewMode} />
        ) : services.length > 0 ? (
          <Box>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  <Typography variant="overline" sx={{ fontWeight: 800, color: "primary.main", display: "block" }}>
                    {searchTerm ? `Resultados para "${searchTerm}"` : "Serviços de Pet Shop"}
                  </Typography>
                  {hasClientWithPets && (
                    <Chip
                      label={showAllServices ? `Todos (${services.length})` : `Compatíveis (${services.length})`}
                      size="small"
                      color={showAllServices ? "default" : "primary"}
                      variant={showAllServices ? "outlined" : "filled"}
                      sx={{ fontSize: "0.65rem", height: 20, fontWeight: 800 }}
                    />
                  )}
                </Box>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  {hasClientWithPets && onToggleShowAllServices && (
                    <Button
                      size="small"
                      variant={showAllServices ? "contained" : "outlined"}
                      onClick={onToggleShowAllServices}
                      sx={{
                        fontSize: "0.75rem",
                        py: 0.5,
                        px: 1.25,
                        borderRadius: 2,
                        textTransform: "none",
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        gap: 0.75,
                      }}
                    >
                      {showAllServices ? (
                        <>
                          <Filter size={14} />
                          Mostrar apenas compatíveis ({compatibleServicesCount ?? 0})
                        </>
                      ) : (
                        <>
                          <ClipboardList size={14} />
                          Mostrar todos os serviços ({totalServicesCount ?? services.length})
                        </>
                      )}
                    </Button>
                  )}
                  <ViewModeToggle viewMode={viewMode} onChange={onViewModeChange} />
                </Box>
              </Box>

              {hasClientWithPets && (
                <Box
                  sx={{
                    px: 1.5,
                    py: 0.75,
                    borderRadius: 2,
                    bgcolor: showAllServices ? alpha("#ff9800", 0.08) : alpha("#1976d2", 0.06),
                    border: "1px solid",
                    borderColor: showAllServices ? alpha("#ff9800", 0.25) : alpha("#1976d2", 0.2),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 1,
                  }}
                >
                  <Typography variant="caption" sx={{ color: "text.primary", fontWeight: 600 }}>
                    {showAllServices ? (
                      <>
                        ⚠️ <strong>Exibindo todos os serviços:</strong> Serviços incompatíveis com os pets de <strong>{selectedClient?.name}</strong> estão sinalizados.
                      </>
                    ) : (
                      <>
                        🐾 <strong>Serviços compatíveis para:</strong>{" "}
                        {activeClientPets.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""}`).join(", ")}
                      </>
                    )}
                  </Typography>
                </Box>
              )}
            </Box>

            <Grid container spacing={viewMode === "grid" ? 2 : 1}>
              {services.slice(0, productLimit).map((service) => {
                const compatiblePets = hasClientWithPets
                  ? getCompatiblePetsForService(service, activeClientPets)
                  : [];
                const isCompatible = !hasClientWithPets || compatiblePets.length > 0;

                return (
                  <Grid
                    size={viewMode === "grid" ? { xs: 6, sm: 6, md: 6, lg: 4, xl: 3 } : { xs: 12 }}
                    key={`serv-${service.id}`}
                  >
                    {viewMode === "grid" ? (
                      <Paper
                        elevation={0}
                        onClick={() => onAddItem(service, "service")}
                        sx={{
                          p: 2,
                          borderRadius: 3,
                          cursor: "pointer",
                          height: "100%",
                          display: "flex",
                          flexDirection: "column",
                          position: "relative",
                          transition: "all 0.2s ease-in-out",
                          border: isCompatible ? "1px solid" : "1px dashed",
                          borderColor: isCompatible ? "divider" : alpha("#d32f2f", 0.4),
                          bgcolor: "background.paper",
                          opacity: isCompatible ? 1 : 0.78,
                          "&:hover": {
                            borderColor: isCompatible ? "primary.main" : "error.main",
                            opacity: 1,
                            "& .add-btn-s": { bgcolor: isCompatible ? "primary.main" : "error.main", color: "white" },
                          },
                        }}
                      >
                        <Box sx={{ mb: 1.5, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                          <Box
                            sx={{
                              width: 36,
                              height: 36,
                              borderRadius: 1.5,
                              bgcolor: isCompatible ? alpha("#9c27b0", 0.08) : alpha("#d32f2f", 0.08),
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: isCompatible ? "primary.main" : "#d32f2f",
                            }}
                          >
                            <ClipboardList size={18} />
                          </Box>
                          <Chip
                            label="SERVIÇO"
                            size="small"
                            color="secondary"
                            sx={{ fontSize: "0.6rem", height: 18, fontWeight: 800 }}
                          />
                        </Box>
                        <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5, color: "text.primary" }}>
                          {service.name}
                        </Typography>

                        {/* Pet compatibility indicator */}
                        {hasClientWithPets && (
                          <Box sx={{ mb: 1, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                            {isCompatible ? (
                              <Chip
                                label={`✓ Compatível: ${compatiblePets.map((p) => p.name).join(", ")}`}
                                size="small"
                                sx={{
                                  fontSize: "0.6rem",
                                  height: 18,
                                  bgcolor: alpha("#2e7d32", 0.08),
                                  color: "#2e7d32",
                                  border: "1px solid",
                                  borderColor: alpha("#2e7d32", 0.2),
                                  fontWeight: 700,
                                }}
                              />
                            ) : (
                              <Chip
                                label="Incompatível"
                                size="small"
                                sx={{
                                  fontSize: "0.6rem",
                                  height: 18,
                                  bgcolor: alpha("#d32f2f", 0.08),
                                  color: "#d32f2f",
                                  border: "1px solid",
                                  borderColor: alpha("#d32f2f", 0.25),
                                  fontWeight: 700,
                                }}
                              />
                            )}
                          </Box>
                        )}

                        {(() => {
                          const speciesLabel = Array.isArray(service.species) ? service.species.join(", ") : service.species;
                          const sizeLabel = service.sizes && service.sizes.length > 0 ? service.sizes.join(", ") : service.size;
                          let coatLabel = "";
                          if (service.coat_types && service.coat_types.length > 0) {
                            coatLabel = service.coat_types.map((c) => getCoatTypeLabel(c as CoatType)).filter(Boolean).join(", ");
                          } else if (service.coat_type) {
                            coatLabel = getCoatTypeLabel(service.coat_type as CoatType);
                          }
                          const hasDetails = speciesLabel || sizeLabel || coatLabel || service.duration_minutes;
                          if (!hasDetails) return null;

                          return (
                            <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mb: 1 }}>
                              {speciesLabel && <Chip label={speciesLabel} size="small" sx={{ fontSize: "0.6rem", height: 18, fontWeight: 600 }} />}
                              {sizeLabel && <Chip label={`Porte ${sizeLabel}`} size="small" color="primary" variant="outlined" sx={{ fontSize: "0.6rem", height: 18, fontWeight: 600 }} />}
                              {coatLabel && <Chip label={`Pel. ${coatLabel}`} size="small" sx={{ fontSize: "0.6rem", height: 18, fontWeight: 600 }} />}
                              {service.duration_minutes && <Chip label={`${service.duration_minutes} min`} size="small" variant="outlined" sx={{ fontSize: "0.6rem", height: 18, fontWeight: 600 }} />}
                            </Box>
                          );
                        })()}
                        <Box sx={{ mt: "auto", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <Typography variant="subtitle1" sx={{ fontWeight: 800, color: isCompatible ? "primary.main" : "text.primary" }}>
                            R$ {((service.price_cents || 0) / 100).toFixed(2)}
                          </Typography>
                          <Box
                            className="add-btn-s"
                            sx={{
                              width: 28,
                              height: 28,
                              borderRadius: "50%",
                              border: "1.5px solid",
                              borderColor: isCompatible ? "secondary.main" : "error.main",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              transition: "all 0.2s",
                            }}
                          >
                            <Plus size={18} />
                          </Box>
                        </Box>
                      </Paper>
                    ) : (
                      <Paper
                        elevation={0}
                        onClick={() => onAddItem(service, "service")}
                        sx={{
                          p: 1.5,
                          borderRadius: 2,
                          cursor: "pointer",
                          display: "flex",
                          alignItems: "center",
                          gap: 2,
                          transition: "all 0.2s",
                          border: isCompatible ? "1px solid" : "1px dashed",
                          borderColor: isCompatible ? "divider" : alpha("#d32f2f", 0.35),
                          bgcolor: "background.paper",
                          opacity: isCompatible ? 1 : 0.78,
                          "&:hover": {
                            borderColor: isCompatible ? "primary.main" : "error.main",
                            bgcolor: alpha("#1976d2", 0.02),
                            opacity: 1,
                            boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                          },
                        }}
                      >
                        <Box
                          sx={{
                            width: 32,
                            height: 32,
                            borderRadius: 1,
                            bgcolor: isCompatible ? alpha("#9c27b0", 0.08) : alpha("#d32f2f", 0.08),
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            color: isCompatible ? "primary.main" : "#d32f2f",
                            flexShrink: 0,
                          }}
                        >
                          <ClipboardList size={18} />
                        </Box>
                        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                            <Typography variant="body2" sx={{ fontWeight: 700 }}>
                              {service.name}
                            </Typography>
                            {hasClientWithPets && (
                              isCompatible ? (
                                <Chip
                                  label={`✓ ${compatiblePets.map((p) => p.name).join(", ")}`}
                                  size="small"
                                  sx={{
                                    fontSize: "0.55rem",
                                    height: 16,
                                    bgcolor: alpha("#2e7d32", 0.08),
                                    color: "#2e7d32",
                                    border: "1px solid",
                                    borderColor: alpha("#2e7d32", 0.2),
                                    fontWeight: 700,
                                  }}
                                />
                              ) : (
                                <Chip
                                  label="Incompatível"
                                  size="small"
                                  sx={{
                                    fontSize: "0.55rem",
                                    height: 16,
                                    bgcolor: alpha("#d32f2f", 0.08),
                                    color: "#d32f2f",
                                    fontWeight: 700,
                                  }}
                                />
                              )
                            )}
                          </Box>
                          {(() => {
                            const speciesLabel = Array.isArray(service.species) ? service.species.join(", ") : service.species;
                            const sizeLabel = service.sizes && service.sizes.length > 0 ? service.sizes.join(", ") : service.size;
                            let coatLabel = "";
                            if (service.coat_types && service.coat_types.length > 0) {
                              coatLabel = service.coat_types.map((c) => getCoatTypeLabel(c as CoatType)).filter(Boolean).join(", ");
                            } else if (service.coat_type) {
                              coatLabel = getCoatTypeLabel(service.coat_type as CoatType);
                            }
                            const hasDetails = speciesLabel || sizeLabel || coatLabel || service.duration_minutes;
                            if (!hasDetails) return null;

                            return (
                              <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.25 }}>
                                {speciesLabel && <Chip label={speciesLabel} size="small" sx={{ fontSize: "0.55rem", height: 16, fontWeight: 600 }} />}
                                {sizeLabel && <Chip label={`Porte ${sizeLabel}`} size="small" color="primary" variant="outlined" sx={{ fontSize: "0.55rem", height: 16, fontWeight: 600 }} />}
                                {coatLabel && <Chip label={`Pel. ${coatLabel}`} size="small" sx={{ fontSize: "0.55rem", height: 16, fontWeight: 600 }} />}
                                {service.duration_minutes && <Chip label={`${service.duration_minutes} min`} size="small" variant="outlined" sx={{ fontSize: "0.55rem", height: 16, fontWeight: 600 }} />}
                              </Box>
                            );
                          })()}
                        </Box>
                        <Typography variant="body2" sx={{ fontWeight: 800, color: isCompatible ? "primary.main" : "text.primary", minWidth: 80, textAlign: "right" }}>
                          R$ {((service.price_cents || 0) / 100).toFixed(2)}
                        </Typography>
                        <IconButton size="small" color={isCompatible ? "primary" : "default"}>
                          <Plus size={18} />
                        </IconButton>
                      </Paper>
                    )}
                  </Grid>
                );
              })}
            </Grid>
          </Box>
        ) : hasClientWithPets && !showAllServices && (totalServicesCount || 0) > 0 ? (
          <Paper elevation={0} sx={{ p: 4, textAlign: "center", border: "1px dashed", borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
            <ClipboardList size={44} style={{ opacity: 0.3, marginBottom: 12, color: "#ff9800" }} />
            <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "text.primary" }}>
              Nenhum serviço compatível com os pets de {selectedClient?.name}
            </Typography>
            <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5, mb: 2.5 }}>
              Os pets cadastrados ({activeClientPets.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""}`).join(", ")}) não possuem compatibilidade com os serviços ativos.
            </Typography>
            {onToggleShowAllServices && (
              <Button variant="contained" size="small" onClick={onToggleShowAllServices}>
                Mostrar todos os {totalServicesCount} serviços
              </Button>
            )}
          </Paper>
        ) : (
          <Box sx={{ textAlign: "center", mt: 10 }}>
            <Filter size={64} style={{ opacity: 0.2, marginBottom: 16 }} />
            <Typography variant="h6" color="text.primary">Nenhum serviço encontrado</Typography>
            <Typography variant="body2" color="text.primary">Tente mudar sua busca</Typography>
          </Box>
        )
      )}

      {/* Packages Tab */}
      {activeTab === "packages" && (
        isLoading ? (
          <POSSkeleton viewMode={viewMode} />
        ) : (
          <Box>
            <Box sx={{ display: "flex", flexDirection: "column", gap: 1.5, mb: 2 }}>
              <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1.25, flexWrap: "wrap" }}>
                  <Typography variant="overline" sx={{ fontWeight: 800, color: "primary.main", display: "block" }}>
                    {searchTerm
                      ? `Resultados para "${searchTerm}"`
                      : packageCategory === "grooming"
                      ? "Pacotes de Serviços / Produtos"
                      : "Pacotes de Creche / Hotel"}
                  </Typography>

                  {/* Seletor de Categoria de Pacotes */}
                  <Box
                    sx={{
                      bgcolor: "background.paper",
                      borderRadius: 2,
                      p: 0.4,
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 0.5,
                      border: "1px solid",
                      borderColor: "divider",
                    }}
                  >
                    <Button
                      size="small"
                      variant={packageCategory === "grooming" ? "contained" : "text"}
                      onClick={() => setPackageCategory("grooming")}
                      sx={{
                        fontSize: "0.72rem",
                        py: 0.4,
                        px: 1.25,
                        minWidth: "auto",
                        borderRadius: 1.5,
                        textTransform: "none",
                        fontWeight: 700,
                        boxShadow: "none",
                        color: packageCategory === "grooming" ? "white" : "text.secondary",
                        "&:hover": { boxShadow: "none" },
                      }}
                    >
                      Banho & Tosa ({packages.length})
                    </Button>
                    <Button
                      size="small"
                      variant={packageCategory === "daycare" ? "contained" : "text"}
                      onClick={() => setPackageCategory("daycare")}
                      sx={{
                        fontSize: "0.72rem",
                        py: 0.4,
                        px: 1.25,
                        minWidth: "auto",
                        borderRadius: 1.5,
                        textTransform: "none",
                        fontWeight: 700,
                        boxShadow: "none",
                        color: packageCategory === "daycare" ? "white" : "text.secondary",
                        "&:hover": { boxShadow: "none" },
                      }}
                    >
                      Creche / Hotel ({daycarePackages.length})
                    </Button>
                  </Box>

                  {packageCategory === "grooming" && hasClientWithPets && (
                    <Chip
                      label={showAllPackages ? `Todos (${packages.length})` : `Compatíveis (${packages.length})`}
                      size="small"
                      color={showAllPackages ? "default" : "primary"}
                      variant={showAllPackages ? "outlined" : "filled"}
                      sx={{ fontSize: "0.65rem", height: 20, fontWeight: 800 }}
                    />
                  )}
                </Box>

                <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                  {packageCategory === "grooming" && hasClientWithPets && onToggleShowAllPackages && (
                    <Button
                      size="small"
                      variant={showAllPackages ? "contained" : "outlined"}
                      onClick={onToggleShowAllPackages}
                      sx={{
                        fontSize: "0.75rem",
                        py: 0.5,
                        px: 1.25,
                        borderRadius: 2,
                        textTransform: "none",
                        fontWeight: 700,
                        display: "flex",
                        alignItems: "center",
                        gap: 0.75,
                      }}
                    >
                      {showAllPackages ? (
                        <>
                          <Filter size={14} />
                          Mostrar apenas compatíveis ({compatiblePackagesCount ?? 0})
                        </>
                      ) : (
                        <>
                          <ShoppingBag size={14} />
                          Mostrar todos os pacotes ({totalPackagesCount ?? packages.length})
                        </>
                      )}
                    </Button>
                  )}
                  <ViewModeToggle viewMode={viewMode} onChange={onViewModeChange} />
                </Box>
              </Box>

              {packageCategory === "grooming" && hasClientWithPets && (
                <Box
                  sx={{
                    px: 1.5,
                    py: 0.75,
                    borderRadius: 2,
                    bgcolor: showAllPackages ? alpha("#ff9800", 0.08) : alpha("#1976d2", 0.06),
                    border: "1px solid",
                    borderColor: showAllPackages ? alpha("#ff9800", 0.25) : alpha("#1976d2", 0.2),
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 1,
                  }}
                >
                  <Typography variant="caption" sx={{ color: "text.primary", fontWeight: 600 }}>
                    {showAllPackages ? (
                      <>
                        ⚠️ <strong>Exibindo todos os pacotes:</strong> Pacotes incompatíveis com os pets de <strong>{selectedClient?.name}</strong> estão sinalizados.
                      </>
                    ) : (
                      <>
                        🐾 <strong>Pacotes compatíveis para:</strong>{" "}
                        {activeClientPets.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""}`).join(", ")}
                      </>
                    )}
                  </Typography>
                </Box>
              )}
            </Box>

            {packageCategory === "grooming" ? (
              packages.length > 0 ? (
                <Grid container spacing={viewMode === "grid" ? 2 : 1}>
                  {packages.slice(0, productLimit).map((pkg) => {
                    const compatiblePets = hasClientWithPets
                      ? getCompatiblePetsForPackage(pkg, activeClientPets, services)
                      : [];
                    const isCompatible = !hasClientWithPets || compatiblePets.length > 0;

                    return (
                      <Grid
                        size={viewMode === "grid" ? { xs: 6, sm: 6, md: 6, lg: 4, xl: 3 } : { xs: 12 }}
                        key={`pkg-${pkg.id}`}
                      >
                        {viewMode === "grid" ? (
                          <Paper
                            elevation={0}
                            onClick={() => onAddItem(pkg, "package")}
                            sx={{
                              p: 2,
                              borderRadius: 3,
                              cursor: "pointer",
                              height: "100%",
                              display: "flex",
                              flexDirection: "column",
                              position: "relative",
                              transition: "all 0.2s ease-in-out",
                              border: isCompatible ? "1px solid" : "1px dashed",
                              borderColor: isCompatible ? "divider" : alpha("#d32f2f", 0.4),
                              bgcolor: "background.paper",
                              opacity: isCompatible ? 1 : 0.78,
                              "&:hover": {
                                borderColor: isCompatible ? "primary.main" : "error.main",
                                opacity: 1,
                                "& .add-btn-p": { bgcolor: isCompatible ? "primary.main" : "error.main", color: "white" },
                              },
                            }}
                          >
                            <Box sx={{ mb: 1.5, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                              <Box
                                sx={{
                                  width: 36,
                                  height: 36,
                                  borderRadius: 1.5,
                                  bgcolor: isCompatible ? alpha("#ff9800", 0.08) : alpha("#d32f2f", 0.08),
                                  display: "flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  color: isCompatible ? "#ff9800" : "#d32f2f",
                                }}
                              >
                                <ShoppingBag size={18} />
                              </Box>
                              <Chip
                                label="PACOTE"
                                size="small"
                                sx={{
                                  fontSize: "0.65rem",
                                  fontWeight: 900,
                                  bgcolor: alpha("#ff9800", 0.1),
                                  color: "#ff9800",
                                  border: "none",
                                }}
                              />
                            </Box>

                            <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5, color: "text.primary" }}>
                              {pkg.name}
                            </Typography>

                            {/* Pet compatibility indicator */}
                            {hasClientWithPets && (
                              <Box sx={{ mb: 1, display: "flex", flexWrap: "wrap", gap: 0.5 }}>
                                {isCompatible ? (
                                  <Chip
                                    label={`✓ Compatível: ${compatiblePets.map((p) => p.name).join(", ")}`}
                                    size="small"
                                    sx={{
                                      fontSize: "0.6rem",
                                      height: 18,
                                      bgcolor: alpha("#2e7d32", 0.08),
                                      color: "#2e7d32",
                                      border: "1px solid",
                                      borderColor: alpha("#2e7d32", 0.2),
                                      fontWeight: 700,
                                    }}
                                  />
                                ) : (
                                  <Chip
                                    label="Incompatível"
                                    size="small"
                                    sx={{
                                      fontSize: "0.6rem",
                                      height: 18,
                                      bgcolor: alpha("#d32f2f", 0.08),
                                      color: "#d32f2f",
                                      border: "1px solid",
                                      borderColor: alpha("#d32f2f", 0.25),
                                      fontWeight: 700,
                                    }}
                                  />
                                )}
                              </Box>
                            )}

                            <Typography
                              variant="caption"
                              color="text.primary"
                              sx={{
                                mb: 2,
                                flexGrow: 1,
                                display: "-webkit-box",
                                WebkitLineClamp: 2,
                                WebkitBoxOrient: "vertical",
                                overflow: "hidden",
                              }}
                            >
                              {pkg.description || "Combo promocional"}
                            </Typography>

                            <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: "auto" }}>
                              <Typography variant="subtitle2" sx={{ fontWeight: 800, color: isCompatible ? "primary.main" : "text.primary" }}>
                                R$ {((pkg.price_cents || 0) / 100).toFixed(2)}
                              </Typography>
                              <IconButton
                                size="small"
                                className="add-btn-p"
                                sx={{
                                  transition: "all 0.2s",
                                  bgcolor: alpha("#1976d2", 0.04),
                                }}
                              >
                                <Plus size={18} />
                              </IconButton>
                            </Box>
                          </Paper>
                        ) : (
                          <Paper
                            elevation={0}
                            onClick={() => onAddItem(pkg, "package")}
                            sx={{
                              p: 1.5,
                              borderRadius: 2,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              gap: 2,
                              border: isCompatible ? "1px solid" : "1px dashed",
                              borderColor: isCompatible ? "divider" : alpha("#d32f2f", 0.35),
                              bgcolor: "background.paper",
                              opacity: isCompatible ? 1 : 0.78,
                              "&:hover": {
                                borderColor: isCompatible ? "primary.main" : "error.main",
                                opacity: 1,
                                boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                              },
                            }}
                          >
                            <Box
                              sx={{
                                width: 32,
                                height: 32,
                                borderRadius: 1,
                                bgcolor: isCompatible ? alpha("#ff9800", 0.08) : alpha("#d32f2f", 0.08),
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: isCompatible ? "#ff9800" : "#d32f2f",
                                flexShrink: 0,
                              }}
                            >
                              <ShoppingBag size={18} />
                            </Box>

                            <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                                <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                  {pkg.name}
                                </Typography>
                                {hasClientWithPets && (
                                  isCompatible ? (
                                    <Chip
                                      label={`✓ ${compatiblePets.map((p) => p.name).join(", ")}`}
                                      size="small"
                                      sx={{
                                        fontSize: "0.55rem",
                                        height: 16,
                                        bgcolor: alpha("#2e7d32", 0.08),
                                        color: "#2e7d32",
                                        border: "1px solid",
                                        borderColor: alpha("#2e7d32", 0.2),
                                        fontWeight: 700,
                                      }}
                                    />
                                  ) : (
                                    <Chip
                                      label="Incompatível"
                                      size="small"
                                      sx={{
                                        fontSize: "0.55rem",
                                        height: 16,
                                        bgcolor: alpha("#d32f2f", 0.08),
                                        color: "#d32f2f",
                                        fontWeight: 700,
                                      }}
                                    />
                                  )
                                )}
                              </Box>
                              {pkg.description && (
                                <Typography variant="caption" color="text.secondary" sx={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                                  {pkg.description}
                                </Typography>
                              )}
                            </Box>

                            <Typography variant="body2" sx={{ fontWeight: 800, color: isCompatible ? "primary.main" : "text.primary", minWidth: 80, textAlign: "right" }}>
                              R$ {((pkg.price_cents || 0) / 100).toFixed(2)}
                            </Typography>
                            <IconButton size="small" color={isCompatible ? "primary" : "default"}>
                              <Plus size={18} />
                            </IconButton>
                          </Paper>
                        )}
                      </Grid>
                    );
                  })}
                </Grid>
              ) : hasClientWithPets && !showAllPackages && (totalPackagesCount || 0) > 0 ? (
                <Paper elevation={0} sx={{ p: 4, textAlign: "center", border: "1px dashed", borderColor: "divider", borderRadius: 3, bgcolor: "background.paper" }}>
                  <ShoppingBag size={44} style={{ opacity: 0.3, marginBottom: 12, color: "#ff9800" }} />
                  <Typography variant="subtitle1" sx={{ fontWeight: 800, color: "text.primary" }}>
                    Nenhum pacote compatível com os pets de {selectedClient?.name}
                  </Typography>
                  <Typography variant="body2" sx={{ color: "text.secondary", mt: 0.5, mb: 2.5 }}>
                    Os pets cadastrados ({activeClientPets.map((p) => `${p.name}${p.size ? ` (${p.size})` : ""}`).join(", ")}) não possuem compatibilidade com os pacotes ativos.
                  </Typography>
                  {onToggleShowAllPackages && (
                    <Button variant="contained" size="small" onClick={onToggleShowAllPackages}>
                      Mostrar todos os {totalPackagesCount} pacotes
                    </Button>
                  )}
                </Paper>
              ) : (
                <Box sx={{ textAlign: "center", mt: 10 }}>
                  <Filter size={64} style={{ opacity: 0.2, marginBottom: 16 }} />
                  <Typography variant="h6" color="text.primary">Nenhum pacote encontrado</Typography>
                  <Typography variant="body2" color="text.primary">Tente mudar sua busca</Typography>
                </Box>
              )
            ) : daycarePackages.length > 0 ? (
              <Grid container spacing={viewMode === "grid" ? 2 : 1}>
                {daycarePackages.slice(0, productLimit).map((pkg) => {
                  const detailLabel = pkg.is_monthly
                    ? `Mensalidade • ${pkg.frequency || 1}x na semana`
                    : `${pkg.days_quantity || 1} diária(s)${pkg.validity_days ? ` • Validade: ${pkg.validity_days} dias` : ""}`;
                  const chipLabel = pkg.is_monthly
                    ? `${pkg.frequency || 1}X / SEMANA`
                    : `${pkg.days_quantity || 1} DIÁRIAS`;

                  return (
                    <Grid
                      size={viewMode === "grid" ? { xs: 6, sm: 6, md: 6, lg: 4, xl: 3 } : { xs: 12 }}
                      key={`daycare-pkg-${pkg.id}`}
                    >
                      {viewMode === "grid" ? (
                        <Paper
                          elevation={0}
                          onClick={() => onAddItem({ ...pkg, is_daycare_package: true }, "package")}
                          sx={{
                            p: 2,
                            borderRadius: 3,
                            cursor: "pointer",
                            height: "100%",
                            display: "flex",
                            flexDirection: "column",
                            position: "relative",
                            transition: "all 0.2s ease-in-out",
                            border: "1px solid",
                            borderColor: "divider",
                            bgcolor: "background.paper",
                            "&:hover": {
                              borderColor: "primary.main",
                              "& .add-btn-p": { bgcolor: "primary.main", color: "white" },
                            },
                          }}
                        >
                          <Box sx={{ mb: 1.5, display: "flex", justifyContent: "space-between", alignItems: "flex-start" }}>
                            <Box
                              sx={{
                                width: 36,
                                height: 36,
                                borderRadius: 1.5,
                                bgcolor: alpha("#ff9800", 0.08),
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                color: "#ff9800",
                              }}
                            >
                              <ShoppingBag size={18} />
                            </Box>
                            <Chip
                              label={chipLabel}
                              size="small"
                              sx={{
                                fontSize: "0.65rem",
                                fontWeight: 900,
                                bgcolor: alpha("#ff9800", 0.1),
                                color: "#ff9800",
                                border: "none",
                              }}
                            />
                          </Box>

                          <Typography variant="body2" sx={{ fontWeight: 700, mb: 0.5, color: "text.primary" }}>
                            {pkg.name}
                          </Typography>

                          <Typography
                            variant="caption"
                            color="text.secondary"
                            sx={{
                              mb: 2,
                              flexGrow: 1,
                              display: "-webkit-box",
                              WebkitLineClamp: 2,
                              WebkitBoxOrient: "vertical",
                              overflow: "hidden",
                            }}
                          >
                            {detailLabel}
                          </Typography>

                          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", mt: "auto" }}>
                            <Typography variant="subtitle2" sx={{ fontWeight: 800, color: "primary.main" }}>
                              R$ {((pkg.price_cents || 0) / 100).toFixed(2)}
                            </Typography>
                            <IconButton
                              size="small"
                              className="add-btn-p"
                              sx={{
                                transition: "all 0.2s",
                                bgcolor: alpha("#1976d2", 0.04),
                              }}
                            >
                              <Plus size={18} />
                            </IconButton>
                          </Box>
                        </Paper>
                      ) : (
                        <Paper
                          elevation={0}
                          onClick={() => onAddItem({ ...pkg, is_daycare_package: true }, "package")}
                          sx={{
                            p: 1.5,
                            borderRadius: 2,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 2,
                            border: "1px solid",
                            borderColor: "divider",
                            bgcolor: "background.paper",
                            "&:hover": {
                              borderColor: "primary.main",
                              boxShadow: "0 4px 12px rgba(0,0,0,0.05)",
                            },
                          }}
                        >
                          <Box
                            sx={{
                              width: 32,
                              height: 32,
                              borderRadius: 1,
                              bgcolor: alpha("#ff9800", 0.08),
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              color: "#ff9800",
                              flexShrink: 0,
                            }}
                          >
                            <ShoppingBag size={18} />
                          </Box>

                          <Box sx={{ flexGrow: 1, minWidth: 0 }}>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                              <Typography variant="body2" sx={{ fontWeight: 700 }}>
                                {pkg.name}
                              </Typography>
                              <Chip
                                label={chipLabel}
                                size="small"
                                sx={{
                                  fontSize: "0.55rem",
                                  height: 16,
                                  bgcolor: alpha("#ff9800", 0.1),
                                  color: "#ff9800",
                                  fontWeight: 800,
                                }}
                              />
                            </Box>
                            <Typography variant="caption" color="text.secondary" sx={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {detailLabel}
                            </Typography>
                          </Box>

                          <Typography variant="body2" sx={{ fontWeight: 800, color: "primary.main", minWidth: 80, textAlign: "right" }}>
                            R$ {((pkg.price_cents || 0) / 100).toFixed(2)}
                          </Typography>
                          <IconButton size="small" color="primary">
                            <Plus size={18} />
                          </IconButton>
                        </Paper>
                      )}
                    </Grid>
                  );
                })}
              </Grid>
            ) : (
              <Box sx={{ textAlign: "center", mt: 10 }}>
                <Filter size={64} style={{ opacity: 0.2, marginBottom: 16 }} />
                <Typography variant="h6" color="text.primary">Nenhum pacote de creche encontrado</Typography>
                <Typography variant="body2" color="text.primary">Tente mudar sua busca ou cadastre um pacote no módulo de Creche</Typography>
              </Box>
            )}
          </Box>
        )
      )}
      </Box>

      <ProductPhotosPreviewModal
        open={previewProduct !== null}
        onClose={() => setPreviewProduct(null)}
        product={previewProduct}
        onAddToCart={(prod) => onAddItem(prod, "product")}
      />
    </Box>
  );
}
