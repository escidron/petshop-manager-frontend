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
  FormHelperText,
  FormLabel,
  MenuItem,
  Paper,
  Select,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileKey2,
  MapPin,
  Receipt,
  RefreshCw,
  SlidersHorizontal,
  Upload,
  XCircle,
} from "lucide-react";
import dayjs from "dayjs";
import { Button } from "../../components/Button/Button";
import CustomTextField from "../../components/Textfield/CustomTextfield";
import { useAuth } from "../../hooks/useAuth";
import { useToast } from "../../hooks/useToast";
import { maskCep, maskCnpj } from "../../utils/masks";
import { getAddressByCep } from "../../api/services/address";
import {
  activateFiscalAddon,
  cancelFiscalDocument,
  extractFiscalErrorMessage,
  getFiscalConfig,
  getFiscalDanfeEndpointUrl,
  listFiscalDocuments,
  retryFiscalDocument,
  setupAndSyncFiscalConfig,
  updateFiscalConfig,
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

const BRAZIL_STATES = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

const onlyDigits = (val: string) => val.replace(/\D/g, "");

const isValidCnpjClient = (raw: string): boolean => {
  const digits = onlyDigits(raw);
  if (digits.length !== 14 || /^(\d)\1+$/.test(digits)) return false;
  const calc = (weights: number[]) => {
    const sum = weights.reduce((acc, w, idx) => acc + Number(digits[idx]) * w, 0);
    const rem = sum % 11;
    return rem < 2 ? 0 : 11 - rem;
  };
  const d1 = calc([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const d2 = calc([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return Number(digits[12]) === d1 && Number(digits[13]) === d2;
};

type FieldErrorMap = Partial<
  Record<
    | "cnpj"
    | "ie"
    | "razaoSocial"
    | "cep"
    | "street"
    | "number"
    | "neighborhood"
    | "city"
    | "uf"
    | "cscId"
    | "cscToken"
    | "certFile"
    | "certPassword",
    string
  >
>;

const FiscalSettingsSection: React.FC<FiscalSettingsSectionProps> = ({ onDirtyChange }) => {
  const { tenant, checkAuth } = useAuth();
  const toast = useToast();
  const toastRef = useRef(toast);
  toastRef.current = toast;
  const lastFetchedCepRef = useRef<string>("");

  const [config, setConfig] = useState<TenantFiscalConfig | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [savingToggle, setSavingToggle] = useState<"enabled" | "auto" | null>(null);
  const [activating, setActivating] = useState(false);
  const [loadingCep, setLoadingCep] = useState(false);
  const [showAccountantOptions, setShowAccountantOptions] = useState(false);

  // Switches do PDV (salvos automaticamente)
  const [isEnabled, setIsEnabled] = useState(false);
  const [autoEmit, setAutoEmit] = useState(false);

  // Bloco 1: Dados da Empresa
  const [cnpj, setCnpj] = useState("");
  const [razaoSocial, setRazaoSocial] = useState("");
  const [ie, setIe] = useState("");
  const [crt, setCrt] = useState<1 | 2 | 3>(1);
  const [ibgeSilent, setIbgeSilent] = useState("");

  // Bloco 2: Endereço da Loja (herdado do cadastro / salvo junto no Tenant)
  const [cep, setCep] = useState("");
  const [street, setStreet] = useState("");
  const [number, setNumber] = useState("");
  const [complement, setComplement] = useState("");
  const [neighborhood, setNeighborhood] = useState("");
  const [city, setCity] = useState("");
  const [uf, setUf] = useState("");

  // Bloco 3: Credenciais da SEFAZ (CSC + Certificado A1)
  const [cscId, setCscId] = useState("");
  const [cscToken, setCscToken] = useState("");
  const [certFile, setCertFile] = useState<File | null>(null);
  const [certPassword, setCertPassword] = useState("");

  // Accordion opcional do contador
  const [serie, setSerie] = useState(1);
  const [nextNumber, setNextNumber] = useState(1);
  const [defaultCfop, setDefaultCfop] = useState("5102");
  const [defaultCsosn, setDefaultCsosn] = useState("102");
  const [defaultOrigem, setDefaultOrigem] = useState("0");

  // Erros inline por campo (igual padrão do cadastro de cliente)
  const [fieldErrors, setFieldErrors] = useState<FieldErrorMap>({});

  const clearFieldError = (field: keyof FieldErrorMap) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // Histórico de cupons
  const [documents, setDocuments] = useState<FiscalDocument[]>([]);
  const [loadingDocs, setLoadingDocs] = useState(false);
  const [retryingId, setRetryingId] = useState<number | null>(null);

  // Modal de cancelamento
  const [cancelTarget, setCancelTarget] = useState<FiscalDocument | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);

  const populateForm = useCallback(
    (cfg: TenantFiscalConfig) => {
      setConfig(cfg);
      setIsEnabled(cfg.is_enabled);
      setAutoEmit(cfg.auto_emit_on_sale);

      const fallbackCnpj =
        cfg.cnpj || (onlyDigits(tenant?.document || "").length === 14 ? tenant?.document || "" : "");
      setCnpj(fallbackCnpj ? maskCnpj(fallbackCnpj) : "");
      setRazaoSocial(cfg.razao_social || tenant?.name || "");
      setIe(cfg.inscricao_estadual || "");
      setCrt(cfg.regime_tributario || 1);
      setIbgeSilent(cfg.codigo_municipio_ibge || "");

      const initialCep = cfg.cep || tenant?.cep || "";
      setCep(initialCep ? maskCep(initialCep) : "");
      lastFetchedCepRef.current = onlyDigits(initialCep);
      setStreet(cfg.street || tenant?.street || "");
      setNumber(cfg.number || tenant?.number || "");
      setComplement(cfg.complement || tenant?.complement || "");
      setNeighborhood(cfg.neighborhood || tenant?.neighborhood || "");
      setCity(cfg.city || tenant?.city || "");
      setUf((cfg.state || tenant?.state || "").toUpperCase());

      setCscId(cfg.csc_id || "");
      setCscToken("");
      setSerie(cfg.nfce_serie || 1);
      setNextNumber(cfg.nfce_next_number || 1);
      setDefaultCfop(cfg.default_cfop || "5102");
      setDefaultCsosn(cfg.default_csosn || "102");
      setDefaultOrigem(cfg.default_origem || "0");
    },
    [tenant]
  );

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

  // Detecta alterações não salvas (ou arquivo .pfx selecionado aguardando sincronização)
  const isDirty = useMemo(() => {
    if (!config) return false;
    const baseCnpj =
      config.cnpj || (onlyDigits(tenant?.document || "").length === 14 ? tenant?.document || "" : "");
    const baseRazao = config.razao_social || tenant?.name || "";
    const baseCep = config.cep || tenant?.cep || "";
    const baseStreet = config.street || tenant?.street || "";
    const baseNumber = config.number || tenant?.number || "";
    const baseComplement = config.complement || tenant?.complement || "";
    const baseNeighborhood = config.neighborhood || tenant?.neighborhood || "";
    const baseCity = config.city || tenant?.city || "";
    const baseUf = (config.state || tenant?.state || "").toUpperCase();

    return (
      onlyDigits(cnpj) !== onlyDigits(baseCnpj) ||
      razaoSocial.trim() !== baseRazao.trim() ||
      onlyDigits(ie) !== onlyDigits(config.inscricao_estadual || "") ||
      crt !== (config.regime_tributario || 1) ||
      onlyDigits(cep) !== onlyDigits(baseCep) ||
      street.trim() !== baseStreet.trim() ||
      number.trim() !== baseNumber.trim() ||
      complement.trim() !== baseComplement.trim() ||
      neighborhood.trim() !== baseNeighborhood.trim() ||
      city.trim() !== baseCity.trim() ||
      uf.trim().toUpperCase() !== baseUf ||
      cscId.trim() !== (config.csc_id || "").trim() ||
      cscToken.trim().length > 0 ||
      certFile !== null ||
      certPassword.trim().length > 0 ||
      Number(serie) !== (config.nfce_serie || 1) ||
      Number(nextNumber) !== (config.nfce_next_number || 1) ||
      defaultCfop !== (config.default_cfop || "5102") ||
      defaultCsosn !== (config.default_csosn || "102") ||
      defaultOrigem !== (config.default_origem || "0")
    );
  }, [
    config,
    tenant,
    cnpj,
    razaoSocial,
    ie,
    crt,
    cep,
    street,
    number,
    complement,
    neighborhood,
    city,
    uf,
    cscId,
    cscToken,
    certFile,
    certPassword,
    serie,
    nextNumber,
    defaultCfop,
    defaultCsosn,
    defaultOrigem,
  ]);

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

  const handleCepChange = async (rawValue: string) => {
    const masked = maskCep(rawValue);
    setCep(masked);
    clearFieldError("cep");
    const digits = onlyDigits(masked);

    if (digits.length === 8 && digits !== lastFetchedCepRef.current) {
      lastFetchedCepRef.current = digits;
      setLoadingCep(true);
      try {
        const addr = await getAddressByCep(digits);
        if (addr.street) {
          setStreet(addr.street);
          clearFieldError("street");
        }
        if (addr.neighborhood) {
          setNeighborhood(addr.neighborhood);
          clearFieldError("neighborhood");
        }
        if (addr.city) {
          setCity(addr.city);
          clearFieldError("city");
        }
        if (addr.state) {
          setUf(addr.state.toUpperCase());
          clearFieldError("uf");
        }
        if (addr.ibge) setIbgeSilent(addr.ibge);
      } catch {
        toast.warning("Não foi possível localizar esse CEP automaticamente. Preencha o endereço manualmente.");
      } finally {
        setLoadingCep(false);
      }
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

  const validateForm = (): FieldErrorMap => {
    const errors: FieldErrorMap = {};
    const isMock = config?.effective_provider === "mock";
    const cleanCnpj = onlyDigits(cnpj);

    if (cleanCnpj.length !== 14) {
      errors.cnpj = "Informe o CNPJ com 14 dígitos.";
    } else if (!isMock && !isValidCnpjClient(cleanCnpj)) {
      errors.cnpj = "CNPJ inválido. Confira os números digitados.";
    }

    if (!onlyDigits(ie)) {
      errors.ie = "Informe a Inscrição Estadual (obrigatória para NFC-e).";
    }

    if (!razaoSocial.trim()) {
      errors.razaoSocial = "Informe a Razão Social da empresa.";
    }

    if (onlyDigits(cep).length !== 8) {
      errors.cep = "Informe um CEP válido (8 dígitos).";
    }
    if (!street.trim()) {
      errors.street = "Informe a rua / logradouro.";
    }
    if (!number.trim()) {
      errors.number = "Informe o número.";
    }
    if (!neighborhood.trim()) {
      errors.neighborhood = "Informe o bairro.";
    }
    if (!city.trim()) {
      errors.city = "Informe a cidade.";
    }
    if (uf.trim().length !== 2) {
      errors.uf = "Selecione a UF.";
    }

    if (!isMock) {
      if (!cscId.trim()) {
        errors.cscId = "Informe o ID do CSC (ex: 000001).";
      }
      if (!cscToken.trim() && !config?.has_csc_token) {
        errors.cscToken = "Informe o Código CSC gerado na SEFAZ.";
      }

      const hasExistingCert = Boolean(config?.has_certificate);
      if (!hasExistingCert && !certFile) {
        errors.certFile = "Selecione o arquivo do Certificado Digital A1 (.pfx).";
      }
      if (!hasExistingCert && !certPassword.trim()) {
        errors.certPassword = "Digite a senha do Certificado Digital A1.";
      }
    }

    if (certFile && !certPassword.trim()) {
      errors.certPassword = "Digite a senha do arquivo .pfx selecionado.";
    }
    if (!certFile && certPassword.trim()) {
      errors.certFile = "Selecione o arquivo .pfx/.p12 correspondente à senha.";
    }

    return errors;
  };

  const handleSaveAndSync = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();

    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      toast.error("Preencha os campos destacados em vermelho antes de sincronizar.");
      return;
    }

    setFieldErrors({});
    setSyncing(true);
    try {
      const cleanCnpj = onlyDigits(cnpj);
      const synced = await setupAndSyncFiscalConfig(
        {
          cnpj: cleanCnpj,
          razao_social: razaoSocial.trim(),
          inscricao_estadual: onlyDigits(ie),
          regime_tributario: crt,
          ...(ibgeSilent.length === 7 ? { codigo_municipio_ibge: ibgeSilent } : {}),
          cep: onlyDigits(cep),
          street: street.trim(),
          number: number.trim(),
          complement: complement.trim() || null,
          neighborhood: neighborhood.trim(),
          city: city.trim(),
          state: uf.trim().toUpperCase(),
          csc_id: cscId.trim() || null,
          ...(cscToken.trim() ? { csc_token: cscToken.trim() } : {}),
          nfce_serie: Number(serie) || 1,
          nfce_next_number: Number(nextNumber) || 1,
          default_cfop: defaultCfop || "5102",
          default_csosn: defaultCsosn || "102",
          default_origem: defaultOrigem || "0",
          auto_emit_on_sale: autoEmit,
        },
        certFile,
        certPassword.trim() || null
      );

      setCertFile(null);
      setCertPassword("");
      populateForm(synced);
      checkAuth().catch(() => { });
      toast.success(
        synced.has_certificate && synced.certificate_expires_at
          ? `Loja sincronizada e pronta para emitir no PDV! Certificado válido até ${dayjs(synced.certificate_expires_at).format("DD/MM/YYYY")}.`
          : "Loja sincronizada e pronta para emitir cupons no PDV!"
      );
    } catch (error: any) {
      const errCode = error?.response?.data?.detail?.error_code;
      const errMsg = extractFiscalErrorMessage(
        error,
        "Não foi possível salvar e sincronizar os dados fiscais."
      );
      if (errCode === "INVALID_TENANT_CNPJ") setFieldErrors({ cnpj: errMsg });
      else if (errCode === "MISSING_IE") setFieldErrors({ ie: errMsg });
      else if (errCode === "MISSING_RAZAO_SOCIAL") setFieldErrors({ razaoSocial: errMsg });
      else if (errCode === "MISSING_CSC") setFieldErrors({ cscId: errMsg, cscToken: errMsg });
      else if (errCode === "INVALID_CERTIFICATE_PASSWORD" || errCode === "MISSING_CERTIFICATE_PASSWORD")
        setFieldErrors({ certPassword: errMsg });
      else if (errCode === "CERTIFICATE_EXPIRED" || errCode === "MISSING_CERTIFICATE" || errCode === "INVALID_CERTIFICATE")
        setFieldErrors({ certFile: errMsg });

      toast.error(errMsg);
    } finally {
      setSyncing(false);
    }
  };

  const handleToggleEnabled = async (checked: boolean) => {
    setIsEnabled(checked);
    setSavingToggle("enabled");
    try {
      const updated = await updateFiscalConfig({ is_enabled: checked });
      setConfig(updated);
      setIsEnabled(updated.is_enabled);
      toast.success(
        checked ? "Emissão de NFC-e ativada no PDV!" : "Emissão de NFC-e desativada no PDV."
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
            Cupom Fiscal (NFC-e) inativo
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Ative gratuitamente o módulo de Cupom Fiscal (NFC-e) para configurar os dados da sua
            loja e emitir cupons oficiais nas vendas de produtos.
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
            {activating ? "Ativando..." : "Ativar Cupom Fiscal (Grátis)"}
          </Button>
        </Stack>
      </Paper>
    );
  }

  return (
    <Stack spacing={3} sx={{ pb: 3 }}>
      {/* CARD 1: Fluxo único e simples — Dados + Endereço + Certificado + Botão Sincronizar */}
      <Paper sx={{ p: { xs: 2.5, sm: 3.5 }, borderRadius: 4 }}>
        <form onSubmit={handleSaveAndSync}>
          <Stack spacing={3}>
            {/* Cabeçalho */}
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "flex-start",
                flexWrap: "wrap",
                gap: 1.5,
              }}
            >
              <Box>
                <Typography variant="h6" fontWeight={800}>
                  Configuração do Cupom Fiscal (NFC-e)
                </Typography>
                <Typography variant="body2" color="text.secondary">
                  Preencha os dados da sua empresa, anexe o certificado digital e clique em{" "}
                  <strong>Salvar e Sincronizar</strong>.
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} alignItems="center" flexWrap="wrap">
                {config.environment === "homologacao" && (
                  <Chip
                    size="small"
                    variant="outlined"
                    color="info"
                    label="Modo Testes (Homologação)"
                    sx={{ fontWeight: 700 }}
                  />
                )}
                <Chip
                  size="small"
                  icon={
                    config.is_ready_to_emit ? (
                      <CheckCircle2 size={14} />
                    ) : (
                      <AlertTriangle size={14} />
                    )
                  }
                  label={
                    config.is_ready_to_emit
                      ? "Pronto para emitir"
                      : config.focus_company_synced && !config.is_enabled
                        ? "Pausado no PDV"
                        : "Pendente de configuração"
                  }
                  color={
                    config.is_ready_to_emit
                      ? "success"
                      : config.focus_company_synced && !config.is_enabled
                        ? "default"
                        : "warning"
                  }
                  sx={{ fontWeight: 700 }}
                />
              </Stack>
            </Box>

            <Divider />

            {/* SEÇÃO 1: Dados da Empresa */}
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center">
                <Building2 size={18} color="#313485" />
                <Typography variant="subtitle2" fontWeight={800}>
                  1. Dados da Empresa
                </Typography>
              </Stack>

              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  gap: 2,
                }}
              >
                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>CNPJ</FormLabel>
                  <CustomTextField
                    value={cnpj}
                    onChange={(e) => {
                      setCnpj(maskCnpj(e.target.value));
                      clearFieldError("cnpj");
                    }}
                    placeholder="00.000.000/0001-00"
                    error={Boolean(fieldErrors.cnpj)}
                    helperText={fieldErrors.cnpj}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                    Inscrição Estadual (IE)
                  </FormLabel>
                  <CustomTextField
                    value={ie}
                    onChange={(e) => {
                      setIe(e.target.value.replace(/\D/g, ""));
                      clearFieldError("ie");
                    }}
                    placeholder="Somente números"
                    error={Boolean(fieldErrors.ie)}
                    helperText={fieldErrors.ie}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Razão Social</FormLabel>
                  <CustomTextField
                    value={razaoSocial}
                    onChange={(e) => {
                      setRazaoSocial(e.target.value);
                      clearFieldError("razaoSocial");
                    }}
                    placeholder="PETSHOP EXEMPLO LTDA"
                    error={Boolean(fieldErrors.razaoSocial)}
                    helperText={fieldErrors.razaoSocial}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Regime Tributário</FormLabel>
                  <Select
                    size="small"
                    value={crt}
                    onChange={(e) => setCrt(Number(e.target.value) as 1 | 2 | 3)}
                    sx={{ borderRadius: 2 }}
                  >
                    <MenuItem value={1}>Simples Nacional</MenuItem>
                    <MenuItem value={2}>Simples Nacional (Excesso Sublimite)</MenuItem>
                    <MenuItem value={3}>Lucro Presumido / Lucro Real</MenuItem>
                  </Select>
                </FormControl>
              </Box>
            </Stack>

            <Divider />

            {/* SEÇÃO 2: Endereço da Loja */}
            <Stack spacing={2}>
              <Stack direction="row" spacing={1} alignItems="center" justifyContent="space-between">
                <Stack direction="row" spacing={1} alignItems="center">
                  <MapPin size={18} color="#313485" />
                  <Typography variant="subtitle2" fontWeight={800}>
                    2. Endereço da Loja
                  </Typography>
                </Stack>
                {loadingCep && (
                  <Stack direction="row" spacing={0.8} alignItems="center">
                    <CircularProgress size={14} />
                    <Typography variant="caption" color="text.secondary">
                      Buscando CEP...
                    </Typography>
                  </Stack>
                )}
              </Stack>

              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 2fr 1fr" },
                  gap: 2,
                }}
              >
                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>CEP</FormLabel>
                  <CustomTextField
                    value={cep}
                    onChange={(e) => handleCepChange(e.target.value)}
                    placeholder="00000-000"
                    error={Boolean(fieldErrors.cep)}
                    helperText={fieldErrors.cep}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Rua / Logradouro</FormLabel>
                  <CustomTextField
                    value={street}
                    onChange={(e) => {
                      setStreet(e.target.value);
                      clearFieldError("street");
                    }}
                    placeholder="Ex: Rua das Flores"
                    error={Boolean(fieldErrors.street)}
                    helperText={fieldErrors.street}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Número</FormLabel>
                  <CustomTextField
                    value={number}
                    onChange={(e) => {
                      setNumber(e.target.value);
                      clearFieldError("number");
                    }}
                    placeholder="Ex: 120"
                    error={Boolean(fieldErrors.number)}
                    helperText={fieldErrors.number}
                  />
                </FormControl>
              </Box>

              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr 1fr 110px" },
                  gap: 2,
                }}
              >
                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                    Complemento (opcional)
                  </FormLabel>
                  <CustomTextField
                    value={complement}
                    onChange={(e) => setComplement(e.target.value)}
                    placeholder="Ex: Loja 2"
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Bairro</FormLabel>
                  <CustomTextField
                    value={neighborhood}
                    onChange={(e) => {
                      setNeighborhood(e.target.value);
                      clearFieldError("neighborhood");
                    }}
                    placeholder="Ex: Centro"
                    error={Boolean(fieldErrors.neighborhood)}
                    helperText={fieldErrors.neighborhood}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Cidade</FormLabel>
                  <CustomTextField
                    value={city}
                    onChange={(e) => {
                      setCity(e.target.value);
                      clearFieldError("city");
                    }}
                    placeholder="Ex: São Paulo"
                    error={Boolean(fieldErrors.city)}
                    helperText={fieldErrors.city}
                  />
                </FormControl>

                <FormControl fullWidth error={Boolean(fieldErrors.uf)}>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>UF</FormLabel>
                  <Select
                    size="small"
                    value={uf}
                    displayEmpty
                    onChange={(e) => {
                      setUf(String(e.target.value));
                      clearFieldError("uf");
                    }}
                    sx={{ borderRadius: 2 }}
                  >
                    <MenuItem value="">UF</MenuItem>
                    {BRAZIL_STATES.map((st) => (
                      <MenuItem key={st} value={st}>
                        {st}
                      </MenuItem>
                    ))}
                  </Select>
                  {fieldErrors.uf && <FormHelperText>{fieldErrors.uf}</FormHelperText>}
                </FormControl>
              </Box>
            </Stack>

            <Divider />

            {/* SEÇÃO 3: Certificado Digital A1 & CSC (dados do contador) */}
            <Stack spacing={2}>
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
                  <FileKey2 size={18} color="#313485" />
                  <Typography variant="subtitle2" fontWeight={800}>
                    3. Certificado Digital A1 e Código CSC
                  </Typography>
                </Stack>

                {config.has_certificate && config.certificate_expires_at && (
                  <Chip
                    size="small"
                    color={(config.certificate_days_remaining ?? 0) <= 30 ? "warning" : "success"}
                    label={`Certificado válido até ${dayjs(config.certificate_expires_at).format("DD/MM/YYYY")} (${config.certificate_days_remaining}d)`}
                    sx={{ fontWeight: 700 }}
                  />
                )}
              </Box>

              {config.certificate_subject && (
                <Typography variant="caption" color="text.secondary">
                  Certificado atual: <strong>{config.certificate_subject}</strong> — só precisa
                  selecionar um novo arquivo se quiser trocar ou renovar.
                </Typography>
              )}

              <Box
                sx={{
                  display: "grid",
                  gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                  gap: 2,
                }}
              >
                <FormControl fullWidth error={Boolean(fieldErrors.certFile)}>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                    Certificado Digital A1 (.pfx ou .p12){" "}

                  </FormLabel>
                  <Button
                    component="label"
                    variant="outlined"
                    color={fieldErrors.certFile ? "error" : "primary"}
                    startIcon={<Upload size={16} />}
                    sx={{ justifyContent: "flex-start", borderRadius: 2, py: 1, fontWeight: 600 }}
                  >
                    {certFile
                      ? certFile.name
                      : config.has_certificate
                        ? "Trocar arquivo .pfx (opcional)"
                        : "Selecionar arquivo .pfx"}
                    <input
                      type="file"
                      accept=".pfx,.p12"
                      hidden
                      onChange={(e) => {
                        setCertFile(e.target.files?.[0] || null);
                        clearFieldError("certFile");
                      }}
                    />
                  </Button>
                  {fieldErrors.certFile && (
                    <FormHelperText>{fieldErrors.certFile}</FormHelperText>
                  )}
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                    Senha do Certificado{" "}
                  </FormLabel>
                  <CustomTextField
                    type="password"
                    value={certPassword}
                    onChange={(e) => {
                      setCertPassword(e.target.value);
                      clearFieldError("certPassword");
                    }}
                    placeholder={
                      config.has_certificate
                        ? "Informe apenas se estiver trocando o certificado"
                        : "Digite a senha do .pfx"
                    }
                    error={Boolean(fieldErrors.certPassword)}
                    helperText={fieldErrors.certPassword}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>ID do CSC (SEFAZ)</FormLabel>
                  <CustomTextField
                    value={cscId}
                    onChange={(e) => {
                      setCscId(e.target.value);
                      clearFieldError("cscId");
                    }}
                    placeholder="Ex: 000001"
                    error={Boolean(fieldErrors.cscId)}
                    helperText={fieldErrors.cscId}
                  />
                </FormControl>

                <FormControl fullWidth>
                  <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>
                    Código CSC{" "}
                    {config.has_csc_token
                      ? `(salvo: ${config.csc_token_masked} — opcional para manter)`
                      : ""}
                  </FormLabel>
                  <CustomTextField
                    type="password"
                    value={cscToken}
                    onChange={(e) => {
                      setCscToken(e.target.value);
                      clearFieldError("cscToken");
                    }}
                    placeholder={
                      config.has_csc_token
                        ? "Deixe em branco para manter o código atual"
                        : "Código CSC fornecido pelo contador / SEFAZ"
                    }
                    error={Boolean(fieldErrors.cscToken)}
                    helperText={fieldErrors.cscToken}
                  />
                </FormControl>
              </Box>
            </Stack>

            {/* Accordion opcional: Configurações do Contador */}
            <Box
              sx={{
                border: "1px solid #E2E8F0",
                borderRadius: 3,
                overflow: "hidden",
              }}
            >
              <Box
                onClick={() => setShowAccountantOptions((prev) => !prev)}
                sx={{
                  px: 2,
                  py: 1.4,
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
                    Configurações do contador (opcional — Série, Numeração e Padrões Tributários)
                  </Typography>
                </Stack>
                {showAccountantOptions ? <ChevronUp size={18} /> : <ChevronDown size={18} />}
              </Box>

              <Collapse in={showAccountantOptions}>
                <Stack spacing={2} sx={{ p: 2.5 }}>
                  <Typography variant="caption" color="text.secondary">
                    Já preenchido com os valores padrão do Simples Nacional. Só altere caso o seu
                    contador oriente.
                  </Typography>

                  <Box
                    sx={{
                      display: "grid",
                      gridTemplateColumns: { xs: "1fr", sm: "repeat(5, 1fr)" },
                      gap: 2,
                    }}
                  >
                    <FormControl fullWidth>
                      <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Série NFC-e</FormLabel>
                      <CustomTextField
                        type="number"
                        value={serie}
                        onChange={(e) => setSerie(Number(e.target.value))}
                      />
                    </FormControl>

                    <FormControl fullWidth>
                      <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Próximo Nº</FormLabel>
                      <CustomTextField
                        type="number"
                        value={nextNumber}
                        onChange={(e) => setNextNumber(Number(e.target.value))}
                      />
                    </FormControl>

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
                      <FormLabel sx={{ color: "text.primary", mb: 0.5 }}>Origem</FormLabel>
                      <Select
                        size="small"
                        value={defaultOrigem}
                        onChange={(e) => setDefaultOrigem(String(e.target.value))}
                        sx={{ borderRadius: 2 }}
                      >
                        <MenuItem value="0">0 - Nacional</MenuItem>
                        <MenuItem value="1">1 - Importação Direta</MenuItem>
                        <MenuItem value="2">2 - Estrang. Mercado Interno</MenuItem>
                      </Select>
                    </FormControl>
                  </Box>
                </Stack>
              </Collapse>
            </Box>

            {/* Botão Único Principal */}
            <Box
              sx={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 2,
                pt: 0.5,
              }}
            >
              <Typography variant="caption" color="text.secondary">
                Seu certificado A1 e a senha são validados e transmitidos de forma criptografada.
              </Typography>

              <Button
                type="submit"
                variant="contained"
                disabled={syncing}
                startIcon={syncing ? <CircularProgress size={16} color="inherit" /> : <RefreshCw size={16} />}
                sx={{
                  bgcolor: "#313485",
                  fontWeight: 700,
                  px: 3.5,
                  py: 1.2,
                  borderRadius: 2.5,
                  "&:hover": { bgcolor: "#252869" },
                }}
              >
                {syncing
                  ? "Sincronizando..."
                  : config.focus_company_synced
                    ? "Salvar e Sincronizar"
                    : "Salvar e Sincronizar Loja"}
              </Button>
            </Box>
          </Stack>
        </form>
      </Paper>

      {/* CARD 2: Preferência no Caixa (PDV) — aparece assim que a loja já foi sincronizada */}
      {(config.focus_company_synced || config.is_ready_to_emit) && (
        <Paper sx={{ p: { xs: 2.5, sm: 3 }, borderRadius: 4 }}>
          <Stack spacing={2}>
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
                <Typography variant="subtitle1" fontWeight={800}>
                  Emissão no Caixa (PDV)
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  {isEnabled
                    ? autoEmit
                      ? "Automático: o cupom fiscal já vem marcado ao cobrar (o caixa pode desmarcar se não quiser)."
                      : "Manual: o cupom fiscal vem desmarcado e o caixa só ativa quando o cliente pedir."
                    : "A emissão de cupons no caixa está pausada temporariamente."}
                </Typography>
              </Box>

              <Stack direction="row" spacing={1} alignItems="center">
                {isEnabled ? (
                  <>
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
                    <Button
                      size="small"
                      variant="text"
                      disabled={savingToggle !== null}
                      onClick={() => handleToggleEnabled(false)}
                      sx={{ fontWeight: 600, color: "text.secondary", ml: 0.5 }}
                    >
                      Pausar
                    </Button>
                  </>
                ) : (
                  <Button
                    size="small"
                    variant="contained"
                    disabled={savingToggle !== null}
                    onClick={() => handleToggleEnabled(true)}
                    sx={{
                      borderRadius: 2,
                      fontWeight: 700,
                      bgcolor: "#313485",
                      "&:hover": { bgcolor: "#252869" },
                    }}
                  >
                    Reativar no PDV
                  </Button>
                )}
              </Stack>
            </Box>
          </Stack>
        </Paper>
      )}

      {/* CARD 3: Histórico de Cupons Fiscais Emitidos */}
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
                          {doc.environment === "homologacao" && (
                            <Typography variant="caption" color="text.secondary">
                              Teste
                            </Typography>
                          )}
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
