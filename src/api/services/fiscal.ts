import apiClient from "../apiClient";

export interface FiscalAddonPackageInfo {
  id: string;
  name: string;
  description: string;
  price_cents: number;
  period: string;
  is_free_tier: boolean;
  features: string[];
}

export interface FiscalAddonStatus {
  addon_package_id: string;
  addon_status: "inactive" | "active";
  addon_price_cents: number;
  addon_activated_at: string | null;
  package: FiscalAddonPackageInfo;
}

export interface TenantFiscalConfig {
  tenant_id: number;
  addon_package_id: string;
  addon_status: "inactive" | "active";
  addon_price_cents: number;
  addon_activated_at: string | null;
  is_enabled: boolean;
  environment: "homologacao" | "producao";
  effective_provider: "mock" | "focus_nfe" | string;
  provider_override: "mock" | "focus_nfe" | null;
  cnpj: string | null;
  razao_social: string | null;
  nome_fantasia: string | null;
  inscricao_estadual: string | null;
  regime_tributario: 1 | 2 | 3;
  codigo_municipio_ibge: string | null;
  cep: string | null;
  street: string | null;
  number: string | null;
  complement: string | null;
  neighborhood: string | null;
  city: string | null;
  state: string | null;
  csc_id: string | null;
  csc_token_masked: string | null;
  has_csc_token: boolean;
  has_certificate: boolean;
  certificate_subject: string | null;
  certificate_uploaded_at: string | null;
  certificate_expires_at: string | null;
  certificate_days_remaining: number | null;
  focus_company_synced: boolean;
  has_focus_token_homologacao: boolean;
  focus_token_homologacao_masked: string | null;
  nfce_serie: number;
  nfce_next_number: number;
  auto_emit_on_sale: boolean;
  default_cfop: string;
  default_csosn: string;
  default_origem: string;
  is_ready_to_emit: boolean;
  missing_requirements: string[];
  created_at: string | null;
  updated_at: string | null;
}

export interface TenantFiscalConfigUpdatePayload {
  is_enabled?: boolean;
  environment?: "homologacao" | "producao";
  provider_override?: "mock" | "focus_nfe" | null;
  cnpj?: string | null;
  razao_social?: string | null;
  nome_fantasia?: string | null;
  inscricao_estadual?: string | null;
  regime_tributario?: 1 | 2 | 3;
  codigo_municipio_ibge?: string | null;
  csc_id?: string | null;
  csc_token?: string | null;
  focus_token_homologacao?: string | null;
  nfce_serie?: number;
  nfce_next_number?: number;
  auto_emit_on_sale?: boolean;
  default_cfop?: string;
  default_csosn?: string;
  default_origem?: string;
  cep?: string | null;
  street?: string | null;
  number?: string | null;
  complement?: string | null;
  neighborhood?: string | null;
  city?: string | null;
  state?: string | null;
  sync_now?: boolean;
}

export interface FiscalCertificateUploadResponse {
  certificate_subject: string;
  certificate_uploaded_at: string;
  certificate_expires_at: string;
  certificate_days_remaining: number;
  synced_with_provider: boolean;
}

export interface FiscalDocument {
  id: number;
  tenant_id: number;
  sale_id: number;
  ref: string;
  model: string;
  environment: string;
  provider: string;
  status: "pending" | "processing" | "authorized" | "rejected" | "cancelled" | "error";
  numero: number | null;
  serie: number | null;
  chave_acesso: string | null;
  protocolo: string | null;
  total_products_amount: number;
  discount_amount: number;
  customer_cpf: string | null;
  danfe_url: string | null;
  xml_url: string | null;
  qrcode_url: string | null;
  cancel_xml_url: string | null;
  sefaz_status_code: string | null;
  sefaz_message: string | null;
  error_code: string | null;
  error_message: string | null;
  attempt_count: number;
  next_retry_at: string | null;
  authorized_at: string | null;
  cancelled_at: string | null;
  cancel_reason: string | null;
  created_at: string;
  updated_at: string;
  can_cancel: boolean;
  can_retry: boolean;
}

export interface FiscalDocumentListResponse {
  items: FiscalDocument[];
  total: number;
  start_date: string | null;
  end_date: string | null;
}

export const extractFiscalErrorMessage = (error: any, fallback: string): string => {
  const detail = error?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && typeof detail.message === "string") {
    return detail.message;
  }
  return fallback;
};

export const getFiscalAddonStatus = async (): Promise<FiscalAddonStatus> => {
  const response = await apiClient.get<FiscalAddonStatus>("/api/v1/fiscal/addon/status");
  return response.data;
};

export const activateFiscalAddon = async (packageId = "nfce_starter"): Promise<FiscalAddonStatus> => {
  const response = await apiClient.post<FiscalAddonStatus>("/api/v1/fiscal/addon/activate", {
    package_id: packageId,
  });
  return response.data;
};

export const deactivateFiscalAddon = async (): Promise<FiscalAddonStatus> => {
  const response = await apiClient.post<FiscalAddonStatus>("/api/v1/fiscal/addon/deactivate");
  return response.data;
};

export const getFiscalConfig = async (): Promise<TenantFiscalConfig> => {
  const response = await apiClient.get<TenantFiscalConfig>("/api/v1/fiscal/config");
  return response.data;
};

export const updateFiscalConfig = async (
  payload: TenantFiscalConfigUpdatePayload
): Promise<TenantFiscalConfig> => {
  const response = await apiClient.put<TenantFiscalConfig>("/api/v1/fiscal/config", payload);
  return response.data;
};

export const setupAndSyncFiscalConfig = async (
  payload: TenantFiscalConfigUpdatePayload,
  certificateFile?: File | null,
  certificatePassword?: string | null
): Promise<TenantFiscalConfig> => {
  const formData = new FormData();
  formData.append("payload", JSON.stringify(payload));
  if (certificateFile) {
    formData.append("certificate_file", certificateFile);
  }
  if (certificatePassword) {
    formData.append("certificate_password", certificatePassword);
  }
  const response = await apiClient.post<TenantFiscalConfig>(
    "/api/v1/fiscal/config/sync",
    formData,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return response.data;
};

export const uploadFiscalCertificate = async (
  file: File,
  password: string
): Promise<FiscalCertificateUploadResponse> => {
  const formData = new FormData();
  formData.append("file", file);
  formData.append("password", password);
  const response = await apiClient.post<FiscalCertificateUploadResponse>(
    "/api/v1/fiscal/config/certificate",
    formData,
    { headers: { "Content-Type": "multipart/form-data" } }
  );
  return response.data;
};

export const emitNfceForSale = async (
  saleId: number,
  customerCpf?: string | null
): Promise<FiscalDocument> => {
  const response = await apiClient.post<FiscalDocument>(`/api/v1/fiscal/sales/${saleId}/emit`, {
    customer_cpf: customerCpf || null,
  });
  return response.data;
};

export const getLatestFiscalDocumentForSale = async (
  saleId: number
): Promise<FiscalDocument | null> => {
  const response = await apiClient.get<FiscalDocument | null>(
    `/api/v1/fiscal/sales/${saleId}/latest`
  );
  return response.data;
};

export const listFiscalDocuments = async (params?: {
  status?: string;
  sale_id?: number;
  start_date?: string;
  end_date?: string;
  skip?: number;
  limit?: number;
}): Promise<FiscalDocumentListResponse> => {
  const response = await apiClient.get<FiscalDocumentListResponse>("/api/v1/fiscal/documents", {
    params,
  });
  return response.data;
};

export const retryFiscalDocument = async (
  documentId: number,
  customerCpf?: string | null
): Promise<FiscalDocument> => {
  const response = await apiClient.post<FiscalDocument>(
    `/api/v1/fiscal/documents/${documentId}/retry`,
    { customer_cpf: customerCpf || null }
  );
  return response.data;
};

export const cancelFiscalDocument = async (
  documentId: number,
  reason: string
): Promise<FiscalDocument> => {
  const response = await apiClient.post<FiscalDocument>(
    `/api/v1/fiscal/documents/${documentId}/cancel`,
    { reason }
  );
  return response.data;
};

export const getFiscalDanfeEndpointUrl = (documentId: number): string => {
  const baseUrl = apiClient.defaults.baseURL || "";
  return `${baseUrl.replace(/\/$/, "")}/api/v1/fiscal/documents/${documentId}/danfe`;
};
