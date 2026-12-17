import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  Alert,
  Box,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControl,
  FormControlLabel,
  FormLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
  alpha,
} from "@mui/material";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Edit2,
  ExternalLink,
  FileKey2,
  MapPin,
  Receipt,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Upload,
  X,
  XCircle,
} from "lucide-react";
import dayjs from "dayjs";
import { Button } from "../../components/Button/Button";
import CustomTextField from "../../components/Textfield/CustomTextfield";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { maskDocument } from "../../utils/masks";
import { getAddressByCep } from "../../api/services/address";
import {
  activateFiscalAddon,
  cancelFiscalDocument,
  extractFiscalErrorMessage,
  getFiscalConfig,
  getFiscalDanfeEndpointUrl,
  listFiscalDocuments,
  retryFiscalDocument,
  updateFiscalConfig,
  uploadFiscalCertificate,
  type FiscalDocument,
  type TenantFiscalConfig,
} from "../../api/services/fiscal";

interface FiscalSettingsSectionProps {
  onDirtyChange?: (isDirty: boolean) => void;
}

const STATUS_META: Record<
  string,
  { label: string; color: "success" | "warning" | "error" | "default" | "info" }
> = {
  authorized: { label: "Autorizada", color: "success" },
  processing: { label: "Processando", color: "info" },
  pending: { label: "Pendente", color: "warning" },
  rejected: { label: "Rejeitada", color: "error" },
  error: { label: "Falha / Retry", color: "warning" },
  cancelled: { label: "Cancelada", color: "default" },
};

const CRT_LABELS: Record<number, string> = {
  1: "1 - Simples Nacional",
  2: "2 - Simples Nacional (Excesso Sublimite)",
  3: "3 - Regime Normal (Lucro Presumido / Real)",
};

const onlyDigits = (val: string) => val.replace(/\D/g, "");

const FiscalSettingsSection: React.FC<FiscalSettingsSectionProps> = ({ onDirtyChange }) => {
  const { tenant } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;

  const [config, setConfig] = useState<TenantFiscalConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savingToggle, setSavingToggle] = useState<"enabled" | "auto" | null>(null);
  const [activating, setActivating] = useState(false);
  const [loadingIbge, setLoadingIbge] = useState(false);

  // Edit mode & collapsible advanced panel
  const [isEditing, setIsEditing] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Switches (auto-saved immediately on toggle)
  const [isEnabled, setIsEnabled] = useState(false);
  const [autoEmit, setAutoEmit] = useState(false);

  // Essential fields
  const [cnpj, setCnpj] = useState("");
  const [razaoSocial, setRazaoSocial] = useState("");
  const [ie, setIe] = useState("");
  const [crt, setCrt] = useState<1 | 2 | 3>(1);
  const [ibge, setIbge] = useState("");

  // Focus / SEFAZ credentials
  const [cscId, setCscId] = useState("");
  const [cscToken, setCscToken] = useState("");
  const [focusTokenHom, setFocusTokenHom] = useState("");

  // Advanced fields
  const [providerOverride, setProviderOverride] = useState<"mock" | "focus_nfe">("mock");
  const [environment, setEnvironment] = useState<"homologacao" | "producao">("homologacao");
  const [nomeFantasia, setNomeFantasia] = useState("");
  const [serie, setSerie] = useState(1);
  const [nextNumber, setNextNumber] = useState(1);
  const [defaultCfop, setDefaultCfop] = useState("5102");
  const [defaultCsosn, setDefaultCsosn] = useState("102");
  const [defaultOrigem, setDefaultOrigem] = useState("0");

  // Certificate upload state
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassword, setCertPassword] = useState("");
  const [uploadingCert, setUploadingCert] = useState(false);

  // Recent documents history
  const [documents, setDocuments] = useState<FiscalDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  // Cancel modal
  const [cancelTarget, setCancelTarget] = useState<FiscalDocument | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const populateForm = useCallback((cfg: TenantFiscalConfig) => {
    setConfig(cfg);
    setIsEnabled(cfg.is_enabled);
    setAutoEmit(cfg.auto_emit_on_sale);
    setEnvironment(cfg.environment);
    setProviderOverride(cfg.effective_provider === "focus_nfe" ? "focus_nfe" : "mock");
    setFocusTokenHom("");
    setCnpj(cfg.cnpj ? maskDocument(cfg.cnpj) : "");
    setRazaoSocial(cfg.razao_social || "");
    setNomeFantasia(cfg.nome_fantasia || "");
    setIe(cfg.inscricao_estadual || "");
    setCrt(cfg.regime_tributario || 1);
    setIbge(cfg.codigo_municipio_ibge || "");
    setCscId(cfg.csc_id || "");
    setCscToken("");
    setSerie(cfg.nfce_serie || 1);
    setNextNumber(cfg.nfce_next_number || 1);
    setDefaultCfop(cfg.default_cfop || "5102");
    setDefaultCsosn(cfg.default_csosn || "102");
    setDefaultOrigem(cfg.default_origem || "0");
  }, []);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const cfg = await getFiscalConfig();
      populateForm(cfg);
      if (cfg.addon_status === "active") {
        setLoadingDocs(true);
        const docsRes = await listFiscalDocuments({ limit: 25 });
        setDocuments(docsRes.items);
      }
    } catch (error) {
      toastRef.current.error(
        extractFiscalErrorMessage(error, "Erro ao carregar configurações fiscais.")
      );
    } finally {
      setLoading(false);
      setLoadingDocs(false);
    }
  }, [populateForm]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Detecta se existe qualquer alteração não salva nos campos do formulário
  const isDirty = useMemo(() => {
    if (!config || !isEditing) return false;
    return (
      onlyDigits(cnpj) !== onlyDigits(config.cnpj || "") ||
      razaoSocial.trim() !== (config.razao_social || "").trim() ||
      nomeFantasia.trim() !== (config.nome_fantasia || "").trim() ||
      onlyDigits(ie) !== onlyDigits(config.inscricao_estadual || "") ||
      crt !== (config.regime_tributario || 1) ||
      onlyDigits(ibge) !== onlyDigits(config.codigo_municipio_ibge || "") ||
      cscId.trim() !== (config.csc_id || "").trim() ||
      cscToken.trim().length > 0 ||
      focusTokenHom.trim().length > 0 ||
      providerOverride !== (config.effective_provider === "focus_nfe" ? "focus_nfe" : "mock") ||
      environment !== config.environment ||
      Number(serie) !== (config.nfce_serie || 1) ||
      Number(nextNumber) !== (config.nfce_next_number || 1) ||
      defaultCfop !== (config.default_cfop || "5102") ||
      defaultCsosn !== (config.default_csosn || "102") ||
      defaultOrigem !== (config.default_origem || "0")
    );
  }, [
    config,
    isEditing,
    cnpj,
    razaoSocial,
    nomeFantasia,
    ie,
    crt,
    ibge,
    cscId,
    cscToken,
    focusTokenHom,
    providerOverride,
    environment,
    serie,
    nextNumber,
    defaultCfop,
    defaultCsosn,
    defaultOrigem,
  ]);

  // Notifica SettingsPage (para bloquear troca de aba) e navegador (beforeunload)
  useEffect(() => {
    onDirtyChange?.(isDirty);
    return () => onDirtyChange?.(false);
  }, [isDirty, onDirtyChange]);

  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  // Auto-save imediato dos switches (impossível esquecer de salvar!)
  const handleToggleEnabled = async (checked: boolean) => {
    setIsEnabled(checked);
    setSavingToggle("enabled");
    try {
      const updated = await updateFiscalConfig({ is_enabled: checked });
      setConfig(updated);
      setIsEnabled(updated.is_enabled);
      toast.success(
        checked
          ? "Emissão de NFC-e ativada no PDV!"
          : "Emissão de NFC-e desativada no PDV."
      );
    } catch (error) {
      setIsEnabled(!checked);
      toast.error(extractFiscalErrorMessage(error, "Não foi possível alterar o status da NFC-e."));
    } finally {
      setSavingToggle(null);
    }
  };

  const handleToggleAutoEmit = async (checked: boolean) => {
    setAutoEmit(checked);
    setSavingToggle("auto");
    try {
      const updated = await updateFiscalConfig({ auto_emit_on_sale: checked });
      setConfig(updated);
      setAutoEmit(updated.auto_emit_on_sale);
      toast.success(
        checked
          ? "Emissão automática no checkout ativada!"
          : "Emissão automática no checkout desativada."
      );
    } catch (error) {
      setAutoEmit(!checked);
      toast.error(extractFiscalErrorMessage(error, "Não foi possível atualizar esta opção."));
    } finally {
      setSavingToggle(null);
    }
  };

  const handleFetchIbgeFromCep = async () => {
    const cep = onlyDigits(tenant?.cep || "");
    if (cep.length !== 8) {
      toast.warning("Cadastre o CEP da loja na aba Geral primeiro para buscar o código IBGE automaticamente.");
      return;
    }
    setLoadingIbge(true);
    try {
      const address = await getAddressByCep(cep);
      if (address.ibge) {
        setIbge(address.ibge);
        toast.success(`Código IBGE preenchido: ${address.ibge} (${address.city}/${address.state})`);
      } else {
        toast.warning("Não foi possível localizar o código IBGE para este CEP.");
      }
    } catch {
      toast.error("Erro ao consultar o CEP da loja.");
    } finally {
      setLoadingIbge(false);
    }
  };

  const handleActivateNow = async () => {
    setActivating(true);
    try {
      await activateFiscalAddon("nfce_starter");
      toast.success("Módulo Cupom Fiscal (NFC-e) ativado gratuitamente!");
      await fetchAll();
    } catch (error) {
      toast.error(extractFiscalErrorMessage(error, "Erro ao ativar módulo fiscal."));
    } finally {
      setActivating(false);
    }
  };

  const handleDiscardChanges = () => {
    if (config) {
      populateForm(config);
    }
    setIsEditing(false);
  };

  const handleSaveConfig = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    setSaving(true);
    try {
      const updated = await updateFiscalConfig({
        is_enabled: isEnabled,
        auto_emit_on_sale: autoEmit,
        environment,
        provider_override: providerOverride,
        cnpj,
        razao_social: razaoSocial,
        nome_fantasia: nomeFantasia || null,
        inscricao_estadual: ie,
        regime_tributario: crt,
        codigo_municipio_ibge: ibge,
        csc_id: cscId || null,
        ...(cscToken.trim() ? { csc_token: cscToken.trim() } : {}),
        ...(focusTokenHom.trim() ? { focus_token_homologacao: focusTokenHom.trim() } : {}),
        nfce_serie: Number(serie) || 1,
        nfce_next_number: Number(nextNumber) || 1,
        default_cfop: defaultCfop || "5102",
        default_csosn: defaultCsosn || "102",
        default_origem: defaultOrigem || "0",
      });
      populateForm(updated);
      setIsEditing(false);
      toast.success("Configurações fiscais salvas com sucesso!");
    } catch (error) {
      toast.error(extractFiscalErrorMessage(error, "Erro ao salvar configurações fiscais."));
    } finally {
      setSaving(false);
    }
  };

  const handleUploadCertificate = async () => {
    if (!certFile || !certPassword.trim()) {
      toast.error("Selecione o arquivo .pfx/.p12 e informe a senha do certificado.");
      return;
    }
    setUploadingCert(true);
    try {
      const res = await uploadFiscalCertificate(certFile, certPassword);
      toast.success(
        `Certificado A1 validado! Válido até ${dayjs(res.certificate_expires_at).format("DD/MM/YYYY")}.`
      );
      setCertFile(null);
      setCertPassword("");
      await fetchAll();
    } catch (error) {
      toast.error(extractFiscalErrorMessage(error, "Erro ao validar certificado digital."));
    } finally {
      setUploadingCert(false);
    }
  };

  const handleRetryDoc = async (doc: FiscalDocument) => {
    setRetryingId(doc.id);
    try {
      const updated = await retryFiscalDocument(doc.id);
      if (updated.status === "authorized") {
        toast.success(`NFC-e #${updated.numero} autorizada com sucesso!`);
      } else {
        toast.warning(updated.error_message || `Status atualizado: ${updated.status}`);
      }
      const docsRes = await listFiscalDocuments({ limit: 25 });
      setDocuments(docsRes.items);
    } catch (error) {
      toast.error(extractFiscalErrorMessage(error, "Erro ao reenviar NFC-e."));
    } finally {
      setRetryingId(null);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelTarget) return;
    if (cancelReason.trim().length < 15) {
      toast.error("A justificativa precisa ter no mínimo 15 caracteres (exigência da SEFAZ).");
      return;
    }
    setCancelling(true);
    try {
      await cancelFiscalDocument(cancelTarget.id, cancelReason.trim());
      toast.success("NFC-e cancelada com sucesso!");
      setCancelTarget(null);
      setCancelReason("");
      const docsRes = await listFiscalDocuments({ limit: 25 });
      setDocuments(docsRes.items);
    } catch (error) {
      toast.error(extractFiscalErrorMessage(error, "Erro ao cancelar NFC-e."));
    } finally {
      setCancelling(false);
    }
  };

  if (loading) {
    return (
      <Box sx={{ display: "flex", justifyContent: "center", py: 6 }}>
        <CircularProgress />
      </Box>
    );
  }

  if (!config || config.addon_status !== "active") {
    return (
      <Paper sx={{ p: 4, borderRadius: 4, textAlign: "center" }}>
        <Stack spacing={2} alignItems="center" maxWidth={520} mx="auto">
          <Box
            sx={{
              width: 56,
              height: 56,
              borderRadius: 3,
              bgcolor: "#EEF2FF",
              color: "#313485",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Receipt size={28} />
          </Box>
          <Typography variant="h6" fontWeight={800}>
            Módulo Cupom Fiscal (NFC-e) inativo
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Ative o pacote Cupom Fiscal (NFC-e) sem custo adicional (R$ 0,00/mês) para configurar
            seus dados fiscais e emitir cupons oficiais nas vendas de produtos.
          </Typography>
          <Button
            variant="contained"
            disabled={activating}
            onClick={handleActivateNow}
            sx={{
              bgcolor: "#313485",
              fontWeight: 700,
              px: 3,
              py: 1.1,
              borderRadius: 2.5,
              "&:hover": { bgcolor: "#252869" },
            }}
          >
            {activating ? "Ativando..." : "Ativar Cupom Fiscal (R$ 0,00)"}
          </Button>
        </Stack>
      </Paper>
    );
  }

  const isMockActive = providerOverride === "mock";

  return (
    <Stack spacing={3} sx={{ pb: isDirty ? 10 : 2 }}>
      {/* Banner compacto de status/ambiente */}
      <Alert
        severity={
          isMockActive
            ? "info"
            : config.environment === "producao"
            ? "success"
            : "warning"
        }
        icon={isMockActive ? <ShieldCheck size={20} /> : <Receipt size={20} />}
        sx={{ borderRadius: 3 }}
      >
        <Typography variant="body2" fontWeight={700}>
          {isMockActive
            ? "Modo Simulação (Mock) ativo — sem valor fiscal (ideal para testar o PDV)"
            : config.environment === "producao"
            ? "Focus NFe — Produção (cupons com validade fiscal real)"
            : "Focus NFe — Homologação SEFAZ (sandbox gratuito sem valor fiscal)"}
        </Typography>
        <Typography variant="caption" color="text.secondary">
          {isMockActive
            ? "Não precisa de certificado A1 nem CSC neste modo. Para conectar no sandbox real da Focus NFe, clique em Editar Dados Fiscais > Configurações Avançadas."
            : "Emissões conectadas diretamente à API da Focus NFe."}
        </Typography>
      </Alert>

      {/* Checklist de pendência */}
      {!config.is_ready_to_emit && config.missing_requirements.length > 0 && (
        <Alert severity="warning" icon={<AlertTriangle size={20} />} sx={{ borderRadius: 3 }}>
          <Typography variant="body2" fontWeight={700}>
            Pendência para começar a emitir:
          </Typography>
          <Typography variant="caption">{config.missing_requirements[0]}</Typography>
        </Alert>
      )}

      {/* CARD 1: Controles Rápidos no PDV (salvam automaticamente!) */}
      <Paper sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 4 }}>
        <Stack spacing={2}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 1 }}>
            <Box>
              <Typography variant="subtitle1" fontWeight={800}>
                Ativação no PDV
              </Typography>
              <Typography variant="caption" color="text.secondary">
                Alterações abaixo são salvas automaticamente
              </Typography>
            </Box>
            <Chip
              size="small"
              icon={config.is_ready_to_emit ? <CheckCircle2 size={14} /> : <AlertTriangle size={14} />}
              label={config.is_ready_to_emit ? "Pronto para emitir" : "Configuração pendente"}
              color={config.is_ready_to_emit ? "success" : "warning"}
              sx={{ fontWeight: 700 }}
            />
          </Box>

          <Divider />

          <Stack spacing={2}>
            <FormControlLabel
              control={
                <Switch
                  checked={isEnabled}
                  disabled={savingToggle !== null}
                  onChange={(e) => handleToggleEnabled(e.target.checked)}
                  color="primary"
                />
              }
              label={
                <Box>
                  <Typography variant="body2" fontWeight={700}>
                    Ativar Cupom Fiscal (NFC-e) no PDV
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    Quando ligado, permite emitir NFC-e nas vendas de produtos
                  </Typography>
                </Box>
              }
            />

            {isEnabled && (
              <Box
                sx={{
                  p: 1.8,
                  borderRadius: 2.5,
                  bgcolor: "#F8FAFC",
                  border: "1px solid #E2E8F0",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 1.5,
                }}
              >
                <Box>
                  <Typography variant="body2" fontWeight={700}>
                    Comportamento padrão ao cobrar no caixa
                  </Typography>
                  <Typography variant="caption" color="text.secondary">
                    {autoEmit
                      ? "Automático: o cupom já vem marcado para emitir (o caixa pode desmarcar se não quiser)."
                      : "Manual: vem desmarcado e o caixa só ativa quando o cliente pedir cupom fiscal."}
                  </Typography>
                </Box>
                <Stack direction="row" spacing={1}>
                  <Button
                    size="small"
                    variant={autoEmit ? "contained" : "outlined"}
                    disabled={savingToggle !== null}
                    onClick={() => !autoEmit && handleToggleAutoEmit(true)}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 700,
                      ...(autoEmit ? { bgcolor: "#313485", "&:hover": { bgcolor: "#252869" } } : {}),
                    }}
                  >
                    Automático
                  </Button>
                  <Button
                    size="small"
                    variant={!autoEmit ? "contained" : "outlined"}
                    disabled={savingToggle !== null}
                    onClick={() => autoEmit && handleToggleAutoEmit(false)}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 700,
                      ...(!autoEmit ? { bgcolor: "#313485", "&:hover": { bgcolor: "#252869" } } : {}),
                    }}
                  >
                    Manual
                  </Button>
                </Stack>
              </Box>
            )}
          </Stack>
        </Stack>
      </Paper>

      {/* CARD 2: Dados Fiscais Essenciais (Modo Visualização vs Modo Edição) */}
      <Paper
        sx={{
          p: { xs: 2.5, sm: 3.5 },
          borderRadius: 4,
          border: isEditing ? "2px solid #313485" : "1px solid transparent",
          boxShadow: isEditing
            ? `0 0 0 4px ${alpha("#313485", 0.08)}`
            : undefined,
          transition: "border-color 0.2s, box-shadow 0.2s",
        }}
      >
        <form onSubmit={handleSaveConfig}>
          <Stack spacing={3}>
            {/* Cabeçalho do Card com botão Editar ou Cancelar/Salvar */}
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1.5,
              }}
            >
              <Box>
                <Stack direction="row" spacing={1} alignItems="center">
                  <Typography variant="h6" fontWeight={800}>
                    Dados Fiscais da Loja
                  </Typography>
                  {isEditing && (
                    <Chip
                      size="small"
                      label={isDirty ? "Editando • Alterações não salvas" : "Modo de edição"}
                      color={isDirty ? "warning" : "primary"}
                      sx={{ fontWeight: 700, fontSize: "0.72rem" }}
                    />
                  )}
                </Stack>
                <Typography variant="body2" color="text.secondary">
                  {isEditing
                    ? "Edite os dados abaixo e clique em Salvar Alterações ao terminar."
                    : "Apenas os dados obrigatórios exigidos pela SEFAZ para emissão de NFC-e."}
                </Typography>
              </Box>

              {!isEditing ? (
                <Button
                  variant="outlined"
                  startIcon={<Edit2 size={16} />}
                  onClick={() => setIsEditing(true)}
                  sx={{
                    borderColor: "#313485",
                    color: "#313485",
                    fontWeight: 700,
                    borderRadius: 2,
                    px: 2.5,
                  }}
                >
                  Editar Dados Fiscais
                </Button>
              ) : (
                <Stack direction="row" spacing={1.2}>
                  <Button
                    variant="outlined"
                    disabled={saving}
                    startIcon={<X size={16} />}
                    onClick={handleDiscardChanges}
                    sx={{ borderRadius: 2, fontWeight: 700 }}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    variant="contained"
                    disabled={saving || !isDirty}
                    startIcon={<Save size={16} />}
                    sx={{
                      bgcolor: "#313485",
                      fontWeight: 700,
                      borderRadius: 2,
                      px: 2.5,
                      "&:hover": { bgcolor: "#252869" },
                    }}
                  >
                    {saving ? "Salvando..." : "Salvar Alterações"}
                  </Button>
                </Stack>
              )}
            </Box>

            <Divider />

            {/* MODO LEITURA: Resumo limpo e fácil de conferir */}
            {!isEditing ? (
              <Stack spacing={2.5}>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr", md: "repeat(3, 1fr)" },
                    gap: 2.5,
                  }}
                >
                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      CNPJ do Emitente
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {config.cnpj ? maskDocument(config.cnpj) : "Não informado"}
                    </Typography>
                  </Box>

                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      Razão Social
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {config.razao_social || "Não informada"}
                    </Typography>
                  </Box>

                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      Inscrição Estadual (IE)
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {config.inscricao_estadual || "Não informada"}
                    </Typography>
                  </Box>

                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      Código IBGE do Município
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {config.codigo_municipio_ibge || "Não informado"}
                    </Typography>
                  </Box>

                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      Regime Tributário
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {CRT_LABELS[config.regime_tributario] || "Simples Nacional"}
                    </Typography>
                  </Box>

                  <Box>
                    <Typography variant="caption" color="text.secondary" fontWeight={600}>
                      Provedor / Série
                    </Typography>
                    <Typography variant="body2" fontWeight={700}>
                      {config.effective_provider === "focus_nfe"
                        ? `Focus NFe (${config.environment})`
                        : "Simulação (Mock)"}{" "}
                      • Série {config.nfce_serie} (Próx. #{config.nfce_next_number})
                    </Typography>
                  </Box>
                </Box>

                {config.effective_provider === "focus_nfe" && (
                  <Box
                    sx={{
                      p: 1.5,
                      borderRadius: 2.5,
                      bgcolor: "#F8FAFC",
                      border: "1px solid #E2E8F0",
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 2.5,
                    }}
                  >
                    <Typography variant="caption" color="text.secondary">
                      Token Homologação Focus:{" "}
                      <strong>
                        {config.has_focus_token_homologacao
                          ? config.focus_token_homologacao_masked
                          : "Não configurado"}
                      </strong>
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      CSC SEFAZ:{" "}
                      <strong>
                        {config.csc_id && config.has_csc_token
                          ? `ID ${config.csc_id} (${config.csc_token_masked})`
                          : "Gerenciado no painel Focus / Não informado"}
                      </strong>
                    </Typography>
                  </Box>
                )}
              </Stack>
            ) : (
              /* MODO EDIÇÃO: Campos essenciais + avançados recolhíveis */
              <Stack spacing={3}>
                <Box
                  sx={{
                    display: "grid",
                    gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                    gap: 2,
                  }}
                >
                  <FormControl fullWidth>
                    <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>CNPJ do Emitente</FormLabel>
                    <CustomTextField
                      value={cnpj}
                      onChange={(e) => setCnpj(maskDocument(e.target.value))}
                      placeholder="00.000.000/0001-00"
                    />
                  </FormControl>

                  <FormControl fullWidth>
                    <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                      Inscrição Estadual (IE)
                    </FormLabel>
                    <CustomTextField
                      value={ie}
                      onChange={(e) => setIe(e.target.value.replace(/\D/g, ""))}
                      placeholder="Somente números"
                    />
                  </FormControl>

                  <FormControl fullWidth>
                    <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Razão Social</FormLabel>
                    <CustomTextField
                      value={razaoSocial}
                      onChange={(e) => setRazaoSocial(e.target.value)}
                      placeholder="PETSHOP EXEMPLO LTDA"
                    />
                  </FormControl>

                  <FormControl fullWidth>
                    <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                      Regime Tributário (CRT)
                    </FormLabel>
                    <Select
                      size="small"
                      value={crt}
                      onChange={(e) => setCrt(Number(e.target.value) as 1 | 2 | 3)}
                      sx={{ borderRadius: 2 }}
                    >
                      <MenuItem value={1}>1 - Simples Nacional</MenuItem>
                      <MenuItem value={2}>2 - Simples Nacional (Excesso Sublimite)</MenuItem>
                      <MenuItem value={3}>3 - Regime Normal (Lucro Presumido / Real)</MenuItem>
                    </Select>
                  </FormControl>

                  <FormControl fullWidth sx={{ gridColumn: { sm: "1 / -1" } }}>
                    <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                      Código IBGE do Município
                    </FormLabel>
                    <Stack direction={{ xs: "column", sm: "row" }} spacing={1.5}>
                      <Box sx={{ flex: 1 }}>
                        <CustomTextField
                          value={ibge}
                          onChange={(e) => setIbge(e.target.value.replace(/\D/g, "").slice(0, 7))}
                          placeholder="7 dígitos — ex: 3550308 (São Paulo)"
                        />
                      </Box>
                      <Button
                        variant="outlined"
                        disabled={loadingIbge}
                        startIcon={<MapPin size={16} />}
                        onClick={handleFetchIbgeFromCep}
                        sx={{ borderRadius: 2, fontWeight: 600, whiteSpace: "nowrap" }}
                      >
                        {loadingIbge ? "Buscando..." : "Buscar pelo CEP da loja"}
                      </Button>
                    </Stack>
                  </FormControl>
                </Box>

                {/* Credenciais SEFAZ/Focus — só exibidas quando Provedor = Focus NFe */}
                {!isMockActive && (
                  <>
                    <Divider />
                    <Stack spacing={2}>
                      <Typography variant="subtitle2" fontWeight={800}>
                        Conexão Focus NFe & SEFAZ
                      </Typography>

                      {environment === "homologacao" && (
                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            Token de Homologação da Empresa na Focus NFe{" "}
                            {config.has_focus_token_homologacao
                              ? `(salvo: ${config.focus_token_homologacao_masked})`
                              : "(teste grátis direto)"}
                          </FormLabel>
                          <CustomTextField
                            type="password"
                            value={focusTokenHom}
                            onChange={(e) => setFocusTokenHom(e.target.value)}
                            placeholder={
                              config.has_focus_token_homologacao
                                ? "Deixe em branco para manter o token atual"
                                : "Cole o Token de Homologação do painel Focus NFe"
                            }
                          />
                          <Typography variant="caption" color="text.secondary" sx={{ mt: 0.4 }}>
                            Se você cadastrou a loja + certificado + CSC direto no painel grátis da
                            Focus, basta colar esse token aqui (não precisa preencher CSC abaixo).
                          </Typography>
                        </FormControl>
                      )}

                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                          gap: 2,
                        }}
                      >
                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            ID do Token CSC (opcional se já está na Focus)
                          </FormLabel>
                          <CustomTextField
                            value={cscId}
                            onChange={(e) => setCscId(e.target.value)}
                            placeholder="Ex: 000001"
                          />
                        </FormControl>

                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            Token CSC {config.has_csc_token ? `(salvo: ${config.csc_token_masked})` : ""}
                          </FormLabel>
                          <CustomTextField
                            type="password"
                            value={cscToken}
                            onChange={(e) => setCscToken(e.target.value)}
                            placeholder={
                              config.has_csc_token
                                ? "Deixe em branco para manter o atual"
                                : "Código CSC gerado na SEFAZ"
                            }
                          />
                        </FormControl>
                      </Box>
                    </Stack>
                  </>
                )}

                {/* Configurações Avançadas (Recolhidas por padrão!) */}
                <Box
                  sx={{
                    border: "1px solid #E2E8F0",
                    borderRadius: 3,
                    overflow: "hidden",
                  }}
                >
                  <Box
                    onClick={() => setShowAdvanced((prev) => !prev)}
                    sx={{
                      px: 2,
                      py: 1.5,
                      bgcolor: "#F8FAFC",
                      cursor: "pointer",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                    }}
                  >
                    <Stack direction="row" spacing={1} alignItems="center">
                      <SlidersHorizontal size={16} color="#475569" />
                      <Typography variant="body2" fontWeight={700} color="#334155">
                        Configurações Avançadas (Provedor, Ambiente, Série e Padrões Tributários)
                      </Typography>
                    </Stack>
                    {showAdvanced ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
                  </Box>

                  <Collapse in={showAdvanced}>
                    <Stack spacing={2.5} sx={{ p: 2.5 }}>
                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                          gap: 2,
                        }}
                      >
                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            Provedor Fiscal
                          </FormLabel>
                          <Select
                            size="small"
                            value={providerOverride}
                            onChange={(e) =>
                              setProviderOverride(e.target.value as "mock" | "focus_nfe")
                            }
                            sx={{ borderRadius: 2 }}
                          >
                            <MenuItem value="mock">
                              Simulação Local (Mock — sem conta externa)
                            </MenuItem>
                            <MenuItem value="focus_nfe">
                              Focus NFe (Sandbox / Produção)
                            </MenuItem>
                          </Select>
                        </FormControl>

                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            Ambiente SEFAZ
                          </FormLabel>
                          <Select
                            size="small"
                            value={environment}
                            onChange={(e) =>
                              setEnvironment(e.target.value as "homologacao" | "producao")
                            }
                            sx={{ borderRadius: 2 }}
                          >
                            <MenuItem value="homologacao">Homologação (Testes)</MenuItem>
                            <MenuItem value="producao">Produção (Validade Fiscal)</MenuItem>
                          </Select>
                        </FormControl>

                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            Nome Fantasia (opcional)
                          </FormLabel>
                          <CustomTextField
                            value={nomeFantasia}
                            onChange={(e) => setNomeFantasia(e.target.value)}
                            placeholder="Herda a Razão Social se vazio"
                          />
                        </FormControl>

                        <Box sx={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 1.5 }}>
                          <FormControl fullWidth>
                            <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Série NFC-e</FormLabel>
                            <CustomTextField
                              type="number"
                              value={serie}
                              onChange={(e) => setSerie(Number(e.target.value))}
                            />
                          </FormControl>
                          <FormControl fullWidth>
                            <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                              Próximo Número
                            </FormLabel>
                            <CustomTextField
                              type="number"
                              value={nextNumber}
                              onChange={(e) => setNextNumber(Number(e.target.value))}
                            />
                          </FormControl>
                        </Box>
                      </Box>

                      <Divider />

                      <Box
                        sx={{
                          display: "grid",
                          gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr 1fr" },
                          gap: 2,
                        }}
                      >
                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>CFOP Padrão</FormLabel>
                          <CustomTextField
                            value={defaultCfop}
                            onChange={(e) =>
                              setDefaultCfop(e.target.value.replace(/\D/g, "").slice(0, 4))
                            }
                            placeholder="5102"
                          />
                        </FormControl>

                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>CSOSN Padrão</FormLabel>
                          <CustomTextField
                            value={defaultCsosn}
                            onChange={(e) =>
                              setDefaultCsosn(e.target.value.replace(/\D/g, "").slice(0, 4))
                            }
                            placeholder="102"
                          />
                        </FormControl>

                        <FormControl fullWidth>
                          <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                            Origem Padrão
                          </FormLabel>
                          <Select
                            size="small"
                            value={defaultOrigem}
                            onChange={(e) => setDefaultOrigem(String(e.target.value))}
                            sx={{ borderRadius: 2 }}
                          >
                            <MenuItem value="0">0 - Nacional</MenuItem>
                            <MenuItem value="1">1 - Estrangeira (Importação Direta)</MenuItem>
                            <MenuItem value="2">2 - Estrangeira (Mercado Interno)</MenuItem>
                          </Select>
                        </FormControl>
                      </Box>
                    </Stack>
                  </Collapse>
                </Box>
              </Stack>
            )}
          </Stack>
        </form>
      </Paper>

      {/* CARD 3: Certificado Digital A1 (.pfx) — exibido quando em Focus NFe */}
      {!isMockActive && (
        <Paper sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 4 }}>
          <Stack spacing={2.5}>
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 1,
              }}
            >
              <Stack direction="row" spacing={1.2} alignItems="center">
                <FileKey2 size={20} color="#313485" />
                <Typography variant="h6" fontWeight={800}>
                  Certificado Digital e-CNPJ A1 (.pfx)
                </Typography>
              </Stack>
              {config.has_certificate && config.certificate_expires_at ? (
                <Chip
                  size="small"
                  color={(config.certificate_days_remaining ?? 0) <= 30 ? "warning" : "success"}
                  label={`Válido até ${dayjs(config.certificate_expires_at).format("DD/MM/YYYY")} (${config.certificate_days_remaining}d)`}
                  sx={{ fontWeight: 700 }}
                />
              ) : config.has_focus_token_homologacao && environment === "homologacao" ? (
                <Chip
                  size="small"
                  color="info"
                  label="Opcional (usando certificado já enviado na Focus)"
                  sx={{ fontWeight: 700 }}
                />
              ) : null}
            </Box>

            {config.certificate_subject && (
              <Typography variant="caption" color="text.secondary">
                Titular atual: <strong>{config.certificate_subject}</strong>
              </Typography>
            )}

            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr auto" },
                gap: 2,
                alignItems: "end",
              }}
            >
              <FormControl fullWidth>
                <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                  Arquivo (.pfx ou .p12)
                </FormLabel>
                <Button
                  component="label"
                  variant="outlined"
                  startIcon={<Upload size={16} />}
                  sx={{ justifyContent: "flex-start", borderRadius: 2, py: 1, fontWeight: 600 }}
                >
                  {certFile ? certFile.name : "Selecionar arquivo .pfx"}
                  <input
                    type="file"
                    accept=".pfx,.p12"
                    hidden
                    onChange={(e) => setCertFile(e.target.files?.[0] || null)}
                  />
                </Button>
              </FormControl>

              <FormControl fullWidth>
                <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                  Senha do Certificado
                </FormLabel>
                <CustomTextField
                  type="password"
                  value={certPassword}
                  onChange={(e) => setCertPassword(e.target.value)}
                  placeholder="Digite a senha do .pfx"
                />
              </FormControl>

              <Button
                variant="contained"
                disabled={uploadingCert || !certFile || !certPassword.trim()}
                onClick={handleUploadCertificate}
                sx={{
                  bgcolor: "#313485",
                  fontWeight: 700,
                  px: 3,
                  py: 1.1,
                  borderRadius: 2,
                  "&:hover": { bgcolor: "#252869" },
                }}
              >
                {uploadingCert ? "Validando..." : "Enviar A1"}
              </Button>
            </Box>

            <Typography variant="caption" color="text.secondary">
              O arquivo .pfx e a senha nunca são salvos em texto puro no banco — são validados e
              enviados direto para o cofre criptografado da Focus NFe.
            </Typography>
          </Stack>
        </Paper>
      )}

      {/* CARD 4: Histórico de Cupons Fiscais Emitidos */}
      <Paper sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 4 }}>
        <Stack spacing={2}>
          <Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <Typography variant="h6" fontWeight={800}>
              Últimos Cupons Fiscais (NFC-e)
            </Typography>
            <Button
              variant="outlined"
              size="small"
              startIcon={<RefreshCw size={15} />}
              onClick={fetchAll}
              sx={{ borderRadius: 2, fontWeight: 600 }}
            >
              Atualizar
            </Button>
          </Box>

          {loadingDocs ? (
            <Box sx={{ display: "flex", justifyContent: "center", py: 3 }}>
              <CircularProgress size={24} />
            </Box>
          ) : documents.length === 0 ? (
            <Typography variant="body2" color="text.secondary" sx={{ py: 2, textAlign: "center" }}>
              Nenhum cupom fiscal emitido ainda.
            </Typography>
          ) : (
            <TableContainer>
              <Table size="small">
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ fontWeight: 700 }}>Número</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Venda</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Data</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Valor Produtos</TableCell>
                    <TableCell sx={{ fontWeight: 700 }}>Status</TableCell>
                    <TableCell sx={{ fontWeight: 700 }} align="right">
                      Ações
                    </TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {documents.map((doc) => {
                    const meta = STATUS_META[doc.status] || {
                      label: doc.status,
                      color: "default",
                    };
                    return (
                      <TableRow key={doc.id} hover>
                        <TableCell>
                          <Typography variant="body2" fontWeight={700}>
                            {doc.numero ? `#${doc.numero}` : "—"}
                          </Typography>
                          <Typography variant="caption" color="text.secondary">
                            {doc.provider === "mock" ? "Simulação" : doc.environment}
                          </Typography>
                        </TableCell>
                        <TableCell>Venda #{doc.sale_id}</TableCell>
                        <TableCell>
                          {dayjs(doc.authorized_at || doc.created_at).format("DD/MM/YYYY HH:mm")}
                        </TableCell>
                        <TableCell>
                          R$ {doc.total_products_amount.toFixed(2).replace(".", ",")}
                        </TableCell>
                        <TableCell>
                          <Chip
                            size="small"
                            label={meta.label}
                            color={meta.color}
                            sx={{ fontWeight: 700 }}
                          />
                          {doc.error_message && (
                            <Typography
                              variant="caption"
                              color="error.main"
                              sx={{ display: "block", mt: 0.4, maxWidth: 240 }}
                            >
                              {doc.error_message}
                            </Typography>
                          )}
                        </TableCell>
                        <TableCell align="right">
                          <Stack direction="row" spacing={1} justifyContent="flex-end">
                            {doc.danfe_url && (
                              <Button
                                size="small"
                                variant="outlined"
                                startIcon={<ExternalLink size={14} />}
                                onClick={() =>
                                  window.open(getFiscalDanfeEndpointUrl(doc.id), "_blank")
                                }
                                sx={{ borderRadius: 1.5, fontWeight: 600 }}
                              >
                                DANFE
                              </Button>
                            )}
                            {doc.can_retry && (
                              <Button
                                size="small"
                                variant="contained"
                                disabled={retryingId === doc.id}
                                startIcon={<RefreshCw size={14} />}
                                onClick={() => handleRetryDoc(doc)}
                                sx={{ bgcolor: "#313485", borderRadius: 1.5, fontWeight: 600 }}
                              >
                                {retryingId === doc.id ? "Reenviando..." : "Reenviar"}
                              </Button>
                            )}
                            {doc.can_cancel && (
                              <Button
                                size="small"
                                variant="outlined"
                                color="error"
                                startIcon={<XCircle size={14} />}
                                onClick={() => {
                                  setCancelTarget(doc);
                                  setCancelReason("");
                                }}
                                sx={{ borderRadius: 1.5, fontWeight: 600 }}
                              >
                                Cancelar
                              </Button>
                            )}
                          </Stack>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </TableContainer>
          )}
        </Stack>
      </Paper>

      {/* BARRA FIXA DE ALTERAÇÕES NÃO SALVAS */}
      {isDirty && (
        <Paper
          elevation={8}
          sx={{
            position: "fixed",
            bottom: 20,
            left: "50%",
            transform: "translateX(-50%)",
            zIndex: 1200,
            width: { xs: "calc(100% - 32px)", sm: "auto" },
            minWidth: { sm: 480 },
            px: 3,
            py: 1.8,
            borderRadius: 3,
            bgcolor: "#1E1B4B",
            color: "white",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 2,
            flexWrap: "wrap",
            boxShadow: "0 12px 32px rgba(15, 23, 42, 0.35)",
          }}
        >
          <Stack direction="row" spacing={1.2} alignItems="center">
            <AlertTriangle size={20} color="#FBBF24" />
            <Box>
              <Typography variant="body2" fontWeight={700} color="white">
                Você tem alterações não salvas
              </Typography>
              <Typography variant="caption" sx={{ color: "#CBD5E1" }}>
                Salve antes de sair para aplicar as novas configurações fiscais.
              </Typography>
            </Box>
          </Stack>

          <Stack direction="row" spacing={1.2}>
            <Button
              size="small"
              variant="outlined"
              disabled={saving}
              onClick={handleDiscardChanges}
              sx={{
                color: "white",
                borderColor: "rgba(255,255,255,0.35)",
                fontWeight: 700,
                borderRadius: 2,
                "&:hover": { borderColor: "white", bgcolor: "rgba(255,255,255,0.08)" },
              }}
            >
              Descartar
            </Button>
            <Button
              size="small"
              variant="contained"
              disabled={saving}
              startIcon={<Save size={15} />}
              onClick={() => handleSaveConfig()}
              sx={{
                bgcolor: "#22C55E",
                color: "#052E16",
                fontWeight: 800,
                borderRadius: 2,
                px: 2.2,
                "&:hover": { bgcolor: "#16A34A", color: "white" },
              }}
            >
              {saving ? "Salvando..." : "Salvar Alterações"}
            </Button>
          </Stack>
        </Paper>
      )}

      {/* Dialog de Cancelamento de NFC-e */}
      <Dialog
        open={!!cancelTarget}
        onClose={() => !cancelling && setCancelTarget(null)}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle sx={{ fontWeight: 800 }}>
          Cancelar NFC-e #{cancelTarget?.numero || cancelTarget?.id}
        </DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ pt: 1 }}>
            <Alert severity="warning" sx={{ borderRadius: 2 }}>
              A SEFAZ permite cancelar NFC-e em até 30 minutos após a autorização com justificativa
              mínima de 15 caracteres.
            </Alert>
            <FormControl fullWidth>
              <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                Justificativa do cancelamento
              </FormLabel>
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
          <Button variant="outlined" disabled={cancelling} onClick={() => setCancelTarget(null)}>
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
    </Stack>
  );
};

export default FiscalSettingsSection;
