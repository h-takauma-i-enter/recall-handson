import data from "../data/vehicles.json";

export type RepairStatus = "NOT_REPAIRED" | "REPAIRED";
export type PartKey = "seatbelt" | "meter" | "motor-ecu";

export type Recall = {
  recallNumber: string;
  notificationDate: string;
  component: string;
  partKey: PartKey;
  summary: string;
  remedy: string;
  repairStatus: RepairStatus;
};

export type Vehicle = {
  id: string;
  sampleLabel: string;
  manufacturer: string;
  vehicleName: string;
  modelCode: string;
  chassisNumber: string;
  recalls: Recall[];
};

export const vehicles = data.vehicles as Vehicle[];

export const vehicleNames = [...new Set(vehicles.map((v) => v.vehicleName))];

export type Verdict =
  | "リコール対象・未改修あり"
  | "リコール対象・すべて改修済み"
  | "登録車両・対象リコールなし";

export type LookupResult =
  | { kind: "inputError"; message: string }
  | { kind: "notFound" }
  | { kind: "found"; verdict: Verdict; vehicle: Vehicle };

export const repairStatusLabel: Record<RepairStatus, string> = {
  NOT_REPAIRED: "未改修",
  REPAIRED: "改修済み",
};

export function normalizeChassisNumber(input: string): string {
  return input.trim().replace(/[a-z]/g, (c) => c.toUpperCase());
}

function validate(chassisNumber: string): string | null {
  if (chassisNumber === "") return "車台番号を入力してください。";
  if (!/^[A-Za-z0-9-]+$/.test(chassisNumber)) {
    return "車台番号は半角英数字とハイフンで入力してください。";
  }
  if (!chassisNumber.includes("-")) return "車台番号にハイフン（-）を含めてください。";
  if (chassisNumber.startsWith("-") || chassisNumber.endsWith("-")) {
    return "ハイフンの前と後ろの両方に文字を入力してください。";
  }
  return null;
}

function judge(vehicle: Vehicle): Verdict {
  if (vehicle.recalls.length === 0) return "登録車両・対象リコールなし";
  if (vehicle.recalls.some((r) => r.repairStatus === "NOT_REPAIRED")) {
    return "リコール対象・未改修あり";
  }
  return "リコール対象・すべて改修済み";
}

export function lookup(input: string): LookupResult {
  const chassisNumber = normalizeChassisNumber(input);
  const message = validate(chassisNumber);
  if (message) return { kind: "inputError", message };
  const vehicle = vehicles.find((v) => v.chassisNumber === chassisNumber);
  if (!vehicle) return { kind: "notFound" };
  return { kind: "found", verdict: judge(vehicle), vehicle };
}

export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  return `${year}年${month}月${day}日`;
}
