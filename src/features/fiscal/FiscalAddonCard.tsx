import React, { useState, useEffect, useCallback } from "react";
import { Box, Typography, Stack, Chip, CircularProgress } from "@mui/material";
import { Receipt, CheckCircle2, Settings2 } from "lucide-react";
import { Button } from "../../components/Button/Button";
import {
  getFiscalAddonStatus,
  activateFiscalAddon,
  deactivateFiscalAddon,
  extractFiscalErrorMessage,
  type FiscalAddonStatus,
} from "../../api/services/fiscal";
import { useToast } from "../../hooks/useToast";

interface FiscalAddonCardProps {
  onGoToFiscalSettings?: () => void;
  onStatusChanged?: (status: FiscalAddonStatus) => void;
}

const FiscalAddonCard: React.FC<FiscalAddonCardProps> = ({
  onGoToFiscalSettings,
  onStatusChanged,
}) => {
  const toast = useToast();
  const [statusData, setStatusData] = useState<FiscalAddonStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const loadStatus = useCallback(async () => {
    try {
      const data = await getFiscalAddonStatus();
      setStatusData(data);
    } catch {
      // Silencioso se não conseguir carregar inicialmente
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  const handleToggle = async (activate: boolean) => {
    setSubmitting(true);
    try {
      const updated = activate
        ? await activateFiscalAddon(statusData?.addon_package_id || "nfce_starter")
        : await deactivateFiscalAddon();
      setStatusData(updated);
      onStatusChanged?.(updated);
      toast.success(
        activate
          ? "Módulo Cupom Fiscal (NFC-e) ativado! Configure os dados fiscais na aba Fiscal."
          : "Módulo Cupom Fiscal (NFC-e) desativado."
      );
    } catch (error) {
      toast.error(
        extractFiscalErrorMessage(error, "Não foi possível alterar o módulo fiscal.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <Box
        sx={{
          bgcolor: "white",
          borderRadius: 4,
          p: 3,
          border: "1.5px solid #E2E8F0",
          display: "flex",
          justifyContent: "center",
        }}
      >
        <CircularProgress size={24} />
      </Box>
    );
  }

  const isActive = statusData?.addon_status === "active";
  const pkg = statusData?.package;
  const priceCents = pkg?.price_cents ?? 0;
  const priceLabel =
    priceCents === 0
      ? "R$ 0,00"
      : `R$ ${(priceCents / 100).toFixed(2).replace(".", ",")}`;

  return (
    <Box
      sx={{
        bgcolor: "white",
        borderRadius: 4,
        p: { xs: 2.5, sm: 3.5 },
        border: "1.5px solid #E2E8F0",
        boxShadow: "0 4px 20px rgba(0,0,0,0.03)",
        display: "flex",
        flexDirection: "column",
        gap: 2.5,
      }}
    >
      {/* Header Badge & Icon */}
      <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1.5 }}>
        <Stack direction="row" spacing={1.2} alignItems="center">
          <Box
            sx={{
              bgcolor: "#EEF2FF",
              color: "#313485",
              px: 1.5,
              py: 0.6,
              borderRadius: "8px",
              fontSize: "0.75rem",
              fontWeight: 800,
              letterSpacing: "0.5px",
              border: "1px solid #C7D2FE",
            }}
          >
            MÓDULO FISCAL — CUPOM FISCAL (NFC-e)
          </Box>
          {isActive && (
            <Chip
              size="small"
              icon={<CheckCircle2 size={14} />}
              label="Ativo"
              color="success"
              sx={{ fontWeight: 700 }}
            />
          )}
        </Stack>

        <Box
          sx={{
            width: 42,
            height: 42,
            borderRadius: 2.5,
            bgcolor: "#EEF2FF",
            color: "#313485",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <Receipt size={22} />
        </Box>
      </Box>

      {/* Main Content */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: { xs: "flex-start", md: "center" },
          flexDirection: { xs: "column", md: "row" },
          gap: 2.5,
        }}
      >
        <Box sx={{ flex: 1 }}>
          <Typography variant="h6" fontWeight={800} color="text.primary" sx={{ mb: 0.5 }}>
            {pkg?.name || "Cupom Fiscal (NFC-e)"}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5, lineHeight: 1.5 }}>
            {pkg?.description ||
              "Emita cupons fiscais oficiais (NFC-e Modelo 65) nas vendas de produtos diretamente pelo PDV."}
          </Typography>

          <Stack spacing={0.6}>
            {(pkg?.features || []).map((feat, idx) => (
              <Stack key={idx} direction="row" spacing={1} alignItems="center">
                <CheckCircle2 size={15} color="#16A34A" />
                <Typography variant="caption" color="text.primary" fontWeight={600}>
                  {feat}
                </Typography>
              </Stack>
            ))}
          </Stack>
        </Box>

        {/* Price & Action Box */}
        <Box
          sx={{
            minWidth: { xs: "100%", md: 240 },
            p: 2.5,
            borderRadius: 3,
            bgcolor: "#F8FAFC",
            border: "1px solid #E2E8F0",
            display: "flex",
            flexDirection: "column",
            gap: 1.5,
          }}
        >
          <Box>
            <Stack direction="row" spacing={1} alignItems="baseline">
              <Typography variant="h4" fontWeight={900} color="#0F172A">
                {priceLabel}
              </Typography>
              <Typography variant="body2" color="text.secondary" fontWeight={600}>
                {pkg?.period || "/mês"}
              </Typography>
            </Stack>
            {priceCents === 0 && (
              <Chip
                size="small"
                label="Incluso no seu plano (ativação opcional)"
                sx={{
                  mt: 0.8,
                  bgcolor: "#DCFCE7",
                  color: "#166534",
                  fontWeight: 700,
                  fontSize: "0.72rem",
                }}
              />
            )}
          </Box>

          {!isActive ? (
            <Button
              variant="contained"
              fullWidth
              disabled={submitting}
              onClick={() => handleToggle(true)}
              sx={{
                bgcolor: "#313485",
                fontWeight: 700,
                borderRadius: 2,
                py: 1,
                "&:hover": { bgcolor: "#252869" },
              }}
            >
              {submitting ? "Ativando..." : "Ativar Módulo Fiscal"}
            </Button>
          ) : (
            <Stack spacing={1}>
              {onGoToFiscalSettings && (
                <Button
                  variant="contained"
                  fullWidth
                  startIcon={<Settings2 size={16} />}
                  onClick={onGoToFiscalSettings}
                  sx={{
                    bgcolor: "#313485",
                    fontWeight: 700,
                    borderRadius: 2,
                    py: 1,
                    "&:hover": { bgcolor: "#252869" },
                  }}
                >
                  Configurar NFC-e
                </Button>
              )}
              <Button
                variant="outlined"
                color="error"
                fullWidth
                disabled={submitting}
                onClick={() => handleToggle(false)}
                sx={{ fontWeight: 700, borderRadius: 2, py: 0.8 }}
              >
                {submitting ? "Desativando..." : "Desativar Módulo"}
              </Button>
            </Stack>
          )}
        </Box>
      </Box>
    </Box>
  );
};

export default FiscalAddonCard;
