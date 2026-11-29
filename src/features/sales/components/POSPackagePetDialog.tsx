import { useState, useEffect } from "react";
import {
  Box,
  Typography,
  Checkbox,
  Chip,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  List,
  ListItem,
  IconButton,
  useTheme,
} from "@mui/material";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { ptBR as ptBRPickers } from "@mui/x-date-pickers/locales";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
import dayjs, { type Dayjs } from "dayjs";
import "dayjs/locale/pt-br";
import { Dog, X } from "lucide-react";
import { Button } from "../../../components/Button/Button";
import { CustomDay } from "../../dashboard/DashboardCalendar";
import type { Pet } from "../../pets/types";
import type { Service } from "../../tenant_services/types";
import { getIncompatibleServicesForPet } from "../../../utils/serviceMatcher";

dayjs.locale("pt-br");

const WEEKDAY_OPTIONS = [
  { day: 1, label: "Seg" },
  { day: 2, label: "Ter" },
  { day: 3, label: "Qua" },
  { day: 4, label: "Qui" },
  { day: 5, label: "Sex" },
  { day: 6, label: "Sáb" },
  { day: 0, label: "Dom" },
];

function CustomDatePickerToolbar() {
  return (
    <Box
      sx={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        pt: 1.5,
        pb: 0.5,
        px: 2,
        backgroundColor: "#FFFFFF",
      }}
    >
      <Typography variant="subtitle1" fontWeight={700} color="text.primary">
        Selecionar Data
      </Typography>
    </Box>
  );
}

export interface PendingPackageItem {
  id: number;
  name: string;
  price_cents?: number;
  quantity?: number;
  is_daycare_package?: boolean;
  is_monthly?: boolean;
  frequency?: number | null;
  days_quantity?: number | null;
}

export interface DaycarePackageScheduleSelection {
  startDate: string;
  weekdays: number[];
}

interface POSPackagePetDialogProps {
  open: boolean;
  pendingPackageItem: PendingPackageItem | null;
  clientPets: Pet[];
  packages: Array<{ id: number; items: Array<{ service?: Service; service_id?: number | null; product_id?: number | null }> }>;
  services: Service[];
  pendingPackagePetIds: number[];
  onTogglePet: (petId: number) => void;
  onConfirm: (daycareSchedule?: DaycarePackageScheduleSelection) => void;
  onCancel: () => void;
}

export default function POSPackagePetDialog({
  open,
  pendingPackageItem,
  clientPets,
  packages,
  services,
  pendingPackagePetIds,
  onTogglePet,
  onConfirm,
  onCancel,
}: POSPackagePetDialogProps) {
  const theme = useTheme();
  const [selectedWeekdays, setSelectedWeekdays] = useState<number[]>([]);
  const [startDate, setStartDate] = useState<Dayjs | null>(dayjs());

  const isDaycare = Boolean(pendingPackageItem?.is_daycare_package);
  const isMonthly = isDaycare && pendingPackageItem?.is_monthly !== false;
  const requiredFrequency = isMonthly ? (pendingPackageItem?.frequency || 1) : 0;

  useEffect(() => {
    if (open) {
      setSelectedWeekdays([]);
      setStartDate(dayjs());
    }
  }, [open, pendingPackageItem?.id, pendingPackageItem?.is_daycare_package]);

  const snapDateToNextAllowedWeekday = (
    baseDate: Dayjs | null,
    allowedDays: number[]
  ): Dayjs => {
    const start = (baseDate?.isValid() ? baseDate : dayjs()).startOf("day");
    if (allowedDays.length === 0) return start;
    const minDate = dayjs().startOf("day");
    for (let i = 0; i <= 7; i++) {
      const candidate = minDate.add(i, "day");
      if (allowedDays.includes(candidate.day())) {
        return candidate;
      }
    }
    return start;
  };

  const toggleWeekday = (dayNum: number) => {
    setSelectedWeekdays((prev) => {
      let next: number[];
      if (prev.includes(dayNum)) {
        next = prev.filter((d) => d !== dayNum);
      } else {
        if (isMonthly && requiredFrequency > 0 && prev.length >= requiredFrequency) {
          return prev;
        }
        next = [...prev, dayNum].sort((a, b) => a - b);
      }
      if (next.length > 0) {
        setStartDate((cur) => snapDateToNextAllowedWeekday(cur, next));
      }
      return next;
    });
  };

  const dayOfWeekFormatter = (day: Dayjs) => {
    const days = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"];
    return days[day.day()];
  };

  const sharedDatePickerSlotProps = {
    layout: {
      sx: {
        display: "flex",
        flexDirection: "column",
        overflow: "hidden",
      },
    },
    dialog: {
      sx: {
        "& .MuiDialog-paper": {
          borderRadius: 3,
          overflow: "hidden",
          maxWidth: "calc(100vw - 32px)",
          m: "auto",
        },
      },
    },
    popper: {
      sx: {
        zIndex: 1400,
        "& .MuiDayCalendar-weekDayLabel": {
          color: "#3d4048 !important",
          fontWeight: 700,
          fontSize: "0.75rem",
        },
        "& .MuiPickersDay-root": {
          color: "#3d4048 !important",
          "&.Mui-selected": {
            color: "white !important",
          },
          "&.Mui-disabled": {
            color: "#b8bbc2 !important",
            opacity: 0.4,
          },
        },
      },
    },
    textField: {
      size: "small" as const,
      fullWidth: true,
      placeholder: "DD/MM/AAAA",
      inputMode: "numeric" as const,
      sx: {
        backgroundColor: theme.palette.common.white,
        width: "100%",
        minWidth: "0 !important",
        maxWidth: "100%",
      },
    },
    actionBar: { actions: [] as any },
  };

  const getIncompatibleServices = (pet: Pet): Service[] => {
    if (!pendingPackageItem || pendingPackageItem.is_daycare_package) return [];
    const pkgDef = packages.find((p) => p.id === pendingPackageItem.id);
    if (!pkgDef) return [];
    return getIncompatibleServicesForPet(pkgDef, pet, services);
  };

  const activePets = clientPets.filter((p) => !p.is_deceased);
  const isDaycareScheduleValid =
    !isDaycare ||
    (Boolean(startDate && startDate.isValid()) &&
      (!isMonthly || selectedWeekdays.length === requiredFrequency));

  return (
    <Dialog open={open} onClose={onCancel} maxWidth={isDaycare ? "sm" : "xs"} fullWidth>
      <LocalizationProvider
        dateAdapter={AdapterDayjs}
        adapterLocale="pt-br"
        localeText={
          ptBRPickers.components.MuiLocalizationProvider.defaultProps
            .localeText
        }
      >
        <DialogTitle
          sx={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            bgcolor: "primary.main",
            color: "white",
            py: 1.5,
            px: 2,
          }}
        >
          <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
            <Dog size={18} />
            <Typography variant="subtitle1" fontWeight={700}>
              {isDaycare
                ? `Agendar Pacote de Creche: ${pendingPackageItem?.name}`
                : "Para quais pets é este pacote?"}
            </Typography>
          </Box>
          <IconButton size="small" onClick={onCancel} sx={{ color: "white" }}>
            <X size={18} />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 0 }}>
          {activePets.length === 0 ? (
            <Box sx={{ p: 3, textAlign: "center" }}>
              <Typography color="text.primary" variant="body2">
                Nenhum pet ativo encontrado para este cliente. Por favor, cadastre
                um pet antes de vender o pacote.
              </Typography>
            </Box>
          ) : (
            <>
              <List sx={{ pt: 0 }}>
                {activePets.map((pet) => {
                  const incompatible = getIncompatibleServices(pet);
                  const hasIncompatible = incompatible.length > 0;
                  const isSelected = pendingPackagePetIds.includes(pet.id);

                  return (
                    <ListItem
                      key={pet.id}
                      onClick={() => onTogglePet(pet.id)}
                      sx={{
                        cursor: "pointer",
                        borderBottom: "1px solid",
                        borderColor: "divider",
                        opacity: hasIncompatible ? 0.6 : 1,
                        "&:hover": { bgcolor: "action.hover" },
                        gap: 1.5,
                        px: 2,
                      }}
                    >
                      <Checkbox
                        checked={isSelected}
                        disableRipple
                        sx={{ color: "primary.main", py: 0 }}
                      />
                      <Box sx={{ flex: 1 }}>
                        <Typography
                          variant="body2"
                          fontWeight={700}
                          color={hasIncompatible ? "text.disabled" : "text.primary"}
                        >
                          {pet.name}
                        </Typography>
                        <Typography variant="caption" color="text.primary" display="block">
                          {pet.species} {pet.breed ? `· ${pet.breed}` : ""}{" "}
                          {pet.size ? `· ${pet.size}` : ""}{" "}
                          {pet.coat_type ? `· ${pet.coat_type}` : ""}
                        </Typography>
                        {hasIncompatible && (
                          <Typography
                            variant="caption"
                            color="error.main"
                            sx={{ display: "block", fontWeight: 600 }}
                          >
                            Incompatível:{" "}
                            {incompatible
                              .map((s) => `${s.name}${s.size ? ` (${s.size})` : ""}`)
                              .join(", ")}
                          </Typography>
                        )}
                      </Box>
                    </ListItem>
                  );
                })}
              </List>

              {isDaycare && (
                <Box
                  sx={{
                    p: 2,
                    bgcolor: "#F8FAFC",
                    display: "flex",
                    flexDirection: "column",
                    gap: 2,
                  }}
                >
                  {isMonthly && (
                    <Box>
                      <Box
                        sx={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          mb: 0.75,
                        }}
                      >
                        <Typography
                          variant="caption"
                          sx={{ color: "text.secondary", fontWeight: 700 }}
                        >
                          Dias da Semana na Creche
                        </Typography>
                        <Chip
                          size="small"
                          label={`${selectedWeekdays.length}/${requiredFrequency} dia(s)`}
                          color={
                            selectedWeekdays.length === requiredFrequency
                              ? "success"
                              : "warning"
                          }
                          sx={{
                            height: 20,
                            fontSize: "0.7rem",
                            fontWeight: 700,
                          }}
                        />
                      </Box>
                      <Box sx={{ display: "flex", gap: 0.75, flexWrap: "wrap" }}>
                        {WEEKDAY_OPTIONS.map((w) => {
                          const isSelected = selectedWeekdays.includes(w.day);
                          const isLimitReached =
                            requiredFrequency > 0 &&
                            selectedWeekdays.length >= requiredFrequency;
                          const isDisabled = !isSelected && isLimitReached;

                          return (
                            <Button
                              key={w.day}
                              variant={isSelected ? "contained" : "outlined"}
                              size="small"
                              disabled={isDisabled}
                              sx={{
                                minWidth: 44,
                                height: 38,
                                px: 1.25,
                                borderRadius: 1.5,
                                fontWeight: 700,
                                fontSize: "0.8rem",
                                bgcolor: isSelected ? "primary.main" : "white",
                              }}
                              onClick={() => toggleWeekday(w.day)}
                            >
                              {w.label}
                            </Button>
                          );
                        })}
                      </Box>
                    </Box>
                  )}

                  <Box>
                    <Typography
                      variant="caption"
                      sx={{
                        color: "text.secondary",
                        fontWeight: 700,
                        mb: 0.5,
                        display: "block",
                      }}
                    >
                      Data de Início das Diárias
                    </Typography>
                    <DatePicker
                      format="DD/MM/YYYY"
                      value={startDate}
                      disabled={isMonthly && selectedWeekdays.length === 0}
                      shouldDisableDate={(date) =>
                        isMonthly &&
                        selectedWeekdays.length > 0 &&
                        !selectedWeekdays.includes(date.day())
                      }
                      onChange={(newDate) => setStartDate(newDate)}
                      dayOfWeekFormatter={dayOfWeekFormatter}
                      slots={{
                        day: CustomDay,
                        toolbar: CustomDatePickerToolbar,
                      }}
                      slotProps={sharedDatePickerSlotProps}
                    />
                  </Box>
                </Box>
              )}
            </>
          )}
        </DialogContent>

        {activePets.length > 0 && (
          <DialogActions
            sx={{
              p: 2,
              bgcolor: "background.default",
              borderTop: "1px solid",
              borderColor: "divider",
            }}
          >
            <Button
              variant="contained"
              color="primary"
              disabled={
                pendingPackagePetIds.length === 0 || !isDaycareScheduleValid
              }
              onClick={() => {
                if (isDaycare && startDate && startDate.isValid()) {
                  onConfirm({
                    startDate: startDate.format("YYYY-MM-DD"),
                    weekdays: selectedWeekdays,
                  });
                } else {
                  onConfirm();
                }
              }}
              fullWidth
            >
              Adicionar ao Carrinho
            </Button>
          </DialogActions>
        )}
      </LocalizationProvider>
    </Dialog>
  );
}
