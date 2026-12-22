import React, { useState, useEffect, useCallback } from "react";
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  FormControl,
  FormLabel,
  Stack,
  Typography,
} from "@mui/material";
import { ExternalLink, Receipt, RefreshCw, XCircle } from "lucide-react";
import { Button } from "../../components/Button/Button";
import CustomTextField from "../../components/Textfield/CustomTextfield";
import { useToast } from "../../hooks/useToast";
import { maskDocument } from "../../utils/masks";
import {
  cancelFiscalDocument,
  emitNfceForSale,
  extractFiscalErrorMessage,
  getFiscalConfig,
  getFiscalDanfeEndpointUrl,
  getLatestFiscalDocumentForSale,
  retryFiscalDocument,
  type FiscalDocument,
  type TenantFiscalConfig,
} from "../../api/services/fiscal";

interface SaleFiscalPanelProps {
  saleId: number;
  hasProductItems: boolean;
  defaultCustomerCpf?: string | null;
  initialDocument?: FiscalDocument | null;
  initialError?: string | null;
}

const STATUS_BADGE: Record<
  string,
  { label: string; color: "success" | "warning" | "error" | "info" | "default" }
> = {
  authorized: { label: "NFC-e Autorizada", color: "success" },
  processing: { label: "Processando na SEFAZ", color: "info" },
  pending: { label: "Pendente", color: "warning" },
  rejected: { label: "NFC-e Rejeitada", color: "error" },
  error: { label: "Falha temporária (Reenviar)", color: "warning" },
  cancelled: { label: "NFC-e Cancelada", color: "default" },
};

const SaleFiscalPanel: React.FC<SaleFiscalPanelProps> = ({
  saleId,
  hasProductItems,
  defaultCustomerCpf,
  initialDocument = null,
  initialError = null,
}) => {
  const toast = useToast();
  const [config, setConfig] = useState<TenantFiscalConfig | null>(null);
  const [doc, setDoc] = useState<FiscalDocument | null>(initialDocument);
  const [lastError, setLastError] = useState<string | null>(initialError);
  const [loading, setLoading] = useState(!initialDocument);
  const [showManualEmitForm, setShowManualEmitForm] = useState(Boolean(initialError));
  const [emitting, setEmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [customerCpf, setCustomerCpf] = useState(
    defaultCustomerCpf ? maskDocument(defaultCustomerCpf) : ""
  );

  // Cancel modal state
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const loadData = useCallback(async () => {
    if (!hasProductItems) {
      setLoading(false);
      return;
    }
    if (initialDocument) {
      setDoc(initialDocument);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [cfg, latest] = await Promise.all([
        getFiscalConfig().catch(() => null),
        getLatestFiscalDocumentForSale(saleId).catch(() => null),
      ]);
      setConfig(cfg);
      setDoc(latest);
    } finally {
      setLoading(false);
    }
  }, [saleId, hasProductItems, initialDocument]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  if (!hasProductItems) return null;
  if (loading) {
    return (
      <Box sx={{ px: 2.5, py: 1.5, display: "flex", alignItems: "center", gap: 1 }}>
        <CircularProgress size={16} />
        <Typography variant="caption" color="text.secondary">
          Verificando cupom fiscal...
        </Typography>
      </Box>
    );
  }

  const fiscalActive = Boolean(config && config.addon_status === "active" && config.is_enabled);
  if (!fiscalActive && !doc && !lastError) return null;

  const handleEmit = async () => {
    setEmitting(true);
    setLastError(null);
    try {
      const result = await emitNfceForSale(saleId, customerCpf || null);
      setDoc(result);
      setShowManualEmitForm(false);
      if (result.status === "authorized") {
        toast.success(`Cupom Fiscal (NFC-e #${result.numero}) autorizado!`);
      } else if (result.status === "rejected" || result.status === "error") {
        toast.warning(result.error_message || "Não foi possível autorizar a NFC-e agora.");
      } else {
        toast.info("NFC-e enviada e em processamento na SEFAZ.");
      }
    } catch (error) {
      const msg = extractFiscalErrorMessage(error, "Erro ao emitir NFC-e.");
      setLastError(msg);
      toast.error(msg);
    } finally {
      setEmitting(false);
    }
  };

  const handleRetry = async () => {
    if (!doc) return;
    setRetrying(true);
    setLastError(null);
    try {
      const result = await retryFiscalDocument(doc.id, customerCpf || null);
      setDoc(result);
      if (result.status === "authorized") {
        toast.success(`Cupom Fiscal (NFC-e #${result.numero}) autorizado!`);
      } else {
        toast.warning(result.error_message || `Status: ${result.status}`);
      }
    } catch (error) {
      const msg = extractFiscalErrorMessage(error, "Erro ao reenviar NFC-e.");
      setLastError(msg);
      toast.error(msg);
    } finally {
      setRetrying(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!doc) return;
    if (cancelReason.trim().length < 15) {
      toast.error("A justificativa precisa ter no mínimo 15 caracteres.");
      return;
    }
    setCancelling(true);
    try {
      const updated = await cancelFiscalDocument(doc.id, cancelReason.trim());
      setDoc(updated);
      setCancelOpen(false);
      setCancelReason("");
      toast.success("NFC-e cancelada com sucesso!");
    } catch (error) {
      toast.error(extractFiscalErrorMessage(error, "Erro ao cancelar NFC-e."));
    } finally {
      setCancelling(false);
    }
  };

  // Se o operador escolheu NÃO emitir no checkout (e não houve erro), não empurra campo de CPF na cara:
  // exibe apenas um botão discreto caso o cliente mude de ideia e peça cupom depois.
  if (!doc && !showManualEmitForm) {
    return (
      <Box
        className="no-print"
        sx={{
          mx: 2.5,
          mt: 1.5,
          display: "flex",
          justifyContent: "center",
        }}
      >
        <Button
          size="small"
          variant="text"
          startIcon={<Receipt size={15} />}
          onClick={() => setShowManualEmitForm(true)}
          sx={{
            color: "#475569",
            fontWeight: 600,
            fontSize: "0.8rem",
            textTransform: "none",
            "&:hover": { color: "#313485", bgcolor: "#EEF2FF" },
          }}
        >
          Precisa emitir Cupom Fiscal (NFC-e) desta venda?
        </Button>
      </Box>
    );
  }

  const badge = doc ? STATUS_BADGE[doc.status] || { label: doc.status, color: "default" } : null;

  return (
    <Box
      className="no-print"
      sx={{
        mx: 2.5,
        mt: 2,
        p: 2,
        borderRadius: 3,
        bgcolor: "#F8FAFC",
        border: "1px solid #E2E8F0",
      }}
    >
      <Stack spacing={1.5}>
        <Box
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 1,
          }}
        >
          <Stack direction="row" spacing={1} alignItems="center">
            <Receipt size={18} color="#313485" />
            <Typography variant="subtitle2" fontWeight={800} color="#0F172A">
              Cupom Fiscal (NFC-e)
            </Typography>
          </Stack>
          {badge && (
            <Chip
              size="small"
              label={doc?.numero ? `${badge.label} #${doc.numero}` : badge.label}
              color={badge.color}
              sx={{ fontWeight: 700 }}
            />
          )}
        </Box>

        {!doc ? (
          <Stack spacing={1.2}>
            {lastError && (
              <Alert severity="warning" sx={{ py: 0.5, borderRadius: 2 }}>
                <Typography variant="caption" fontWeight={600}>
                  {lastError}
                </Typography>
              </Alert>
            )}
            <Box sx={{ display: "flex", gap: 1, alignItems: "center", flexWrap: "wrap" }}>
              <Box sx={{ flex: 1, minWidth: 160 }}>
                <CustomTextField
                  size="small"
                  value={customerCpf}
                  onChange={(e) => setCustomerCpf(maskDocument(e.target.value))}
                  placeholder="CPF na nota (opcional)"
                />
              </Box>
              <Button
                variant="contained"
                size="small"
                disabled={emitting}
                startIcon={<Receipt size={15} />}
                onClick={handleEmit}
                sx={{
                  bgcolor: "#313485",
                  fontWeight: 700,
                  borderRadius: 2,
                  px: 2,
                  py: 0.9,
                  "&:hover": { bgcolor: "#252869" },
                }}
              >
                {emitting ? "Emitindo..." : "Emitir NFC-e"}
              </Button>
            </Box>
          </Stack>
        ) : (
          <Stack spacing={1.2}>
            {doc.error_message && (
              <Alert
                severity={doc.status === "rejected" ? "error" : "warning"}
                sx={{ py: 0.5, borderRadius: 2 }}
              >
                <Typography variant="caption" fontWeight={600}>
                  {doc.error_message}
                </Typography>
              </Alert>
            )}

            {doc.chave_acesso && (
              <Typography variant="caption" color="text.secondary" sx={{ wordBreak: "break-all" }}>
                Chave: <strong>{doc.chave_acesso}</strong>
              </Typography>
            )}

            <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap>
              {doc.danfe_url && (
                <Button
                  size="small"
                  variant="contained"
                  startIcon={<ExternalLink size={14} />}
                  onClick={() => window.open(getFiscalDanfeEndpointUrl(doc.id), "_blank")}
                  sx={{ bgcolor: "#313485", fontWeight: 700, borderRadius: 2 }}
                >
                  Imprimir DANFE NFC-e
                </Button>
              )}

              {doc.can_retry && (
                <Button
                  size="small"
                  variant="outlined"
                  disabled={retrying}
                  startIcon={<RefreshCw size={14} />}
                  onClick={handleRetry}
                  sx={{ fontWeight: 700, borderRadius: 2 }}
                >
                  {retrying ? "Reenviando..." : "Tentar Novamente"}
                </Button>
              )}

              {doc.can_cancel && (
                <Button
                  size="small"
                  variant="outlined"
                  color="error"
                  startIcon={<XCircle size={14} />}
                  onClick={() => {
                    setCancelOpen(true);
                    setCancelReason("");
                  }}
                  sx={{ fontWeight: 700, borderRadius: 2 }}
                >
                  Cancelar NFC-e
                </Button>
              )}
            </Stack>
          </Stack>
        )}
      </Stack>

      <Dialog
        open={cancelOpen}
        onClose={() => !cancelling && setCancelOpen(false)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          Cancelar NFC-e #{doc?.numero || doc?.id}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              O cancelamento na SEFAZ exige justificativa com no mínimo 15 caracteres (prazo de 30 min).
            </Alert>
            <FormControl fullWidth>
              <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Justificativa</FormLabel>
              <CustomTextField
                multiline
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Ex: Cliente desistiu da compra no balcão"
              />
              <Typography variant="caption" color="text.secondary" sx={{ mt: 0.5 }}>
                {cancelReason.trim().length}/15 caracteres mínimos
              </Typography>
            </FormControl>
          </Stack>
        </DialogContent>
        <DialogActions sx={{ px: 3, pb: 2.5 }}>
          <Button variant="outlined" disabled={cancelling} onClick={() => setCancelOpen(false)}>
            Voltar
          </Button>
          <Button
            variant="contained"
            color="error"
            disabled={cancelling || cancelReason.trim().length < 15}
            onClick={handleConfirmCancel}
          >
            {cancelling ? "Cancelando..." : "Confirmar Cancelamento"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default SaleFiscalPanel;
