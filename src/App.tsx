import { useState, type FormEvent } from "react";
import {
  formatDate,
  lookup,
  repairStatusLabel,
  vehicleNames,
  vehicles,
  type LookupResult,
  type Vehicle,
} from "./recall";
import { VehicleViewer, type ModelKind } from "./VehicleViewer";

const verdictClass = {
  "リコール対象・未改修あり": "danger",
  "リコール対象・すべて改修済み": "ok",
  "登録車両・対象リコールなし": "info",
} as const;

export function App() {
  const [vehicleName, setVehicleName] = useState("");
  const [sampleId, setSampleId] = useState("");
  const [chassisInput, setChassisInput] = useState("");
  const [result, setResult] = useState<LookupResult | null>(null);
  const [queryCount, setQueryCount] = useState(0);
  const [modelKind, setModelKind] = useState<ModelKind>("car-concept");

  const samples = vehicles.filter((v) => v.vehicleName === vehicleName);

  function changeVehicleName(name: string) {
    setVehicleName(name);
    setSampleId("");
    setChassisInput("");
  }

  function changeSample(id: string) {
    setSampleId(id);
    const sample = vehicles.find((v) => v.id === id);
    if (sample) setChassisInput(sample.chassisNumber);
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setResult(lookup(chassisInput));
    setQueryCount((n) => n + 1);
  }

  return (
    <main>
      <h1>リコール対象車両照会アプリ</h1>
      <p className="lead">
        車台番号を入力すると、その車両に関係するリコール情報と改修状況を確認できます。車種とサンプル車両を選ぶと、車台番号が自動で入力されます。
      </p>

      <form onSubmit={submit} noValidate>
        <div>
          <label htmlFor="vehicle-name">車種</label>
          <select id="vehicle-name" value={vehicleName} onChange={(e) => changeVehicleName(e.target.value)}>
            <option value="">選択してください</option>
            {vehicleNames.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="sample">サンプル車両</label>
          <select
            id="sample"
            value={sampleId}
            onChange={(e) => changeSample(e.target.value)}
            disabled={vehicleName === ""}
          >
            <option value="">{vehicleName === "" ? "先に車種を選択してください" : "選択してください"}</option>
            {samples.map((v) => (
              <option key={v.id} value={v.id}>
                {v.sampleLabel}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label htmlFor="chassis-number">車台番号</label>
          <input
            id="chassis-number"
            type="text"
            value={chassisInput}
            onChange={(e) => setChassisInput(e.target.value)}
            autoComplete="off"
            aria-describedby="chassis-hint"
          />
          <p id="chassis-hint" className="hint">
            例：MXPL10-9900001（半角英数字とハイフン）
          </p>
        </div>

        <button type="submit" className="primary">
          リコール情報を確認
        </button>
      </form>

      <section aria-live="polite" aria-label="照会結果">
        {result && <ResultView key={queryCount} result={result} onModelLoaded={setModelKind} />}
      </section>

      <footer>
        <p>
          本アプリおよび表示データはハンズオン用です。実在するリコール情報を参考にしていますが、車台番号と改修状況はすべて架空です。実際の車両情報の確認には使用できません。
        </p>
        <p>3Dモデル：Car Concept by Eric Chadwick, © 2024 Darmstadt Graphics Group GmbH (CC-BY 4.0)</p>
        {modelKind === "rav4" && <p>RAV4風モデル：jnibarger01/toyota-showroom</p>}
      </footer>
    </main>
  );
}

function ResultView({
  result,
  onModelLoaded,
}: {
  result: LookupResult;
  onModelLoaded: (kind: ModelKind) => void;
}) {
  if (result.kind === "inputError") {
    return (
      <div className="result" role="alert">
        <p className="verdict error">入力エラー</p>
        <p>{result.message}</p>
      </div>
    );
  }

  if (result.kind === "notFound") {
    return (
      <div className="result">
        <p className="verdict none">該当車両なし</p>
        <p>車台番号に誤りがないかご確認ください。サンプル車両から選択することもできます。</p>
      </div>
    );
  }

  const { verdict, vehicle } = result;
  return (
    <div className="result">
      <p className={`verdict ${verdictClass[verdict]}`}>{verdict}</p>
      <VehicleInfo vehicle={vehicle} />
      <VehicleViewer vehicle={vehicle} onModelLoaded={onModelLoaded} />
    </div>
  );
}

function VehicleInfo({ vehicle }: { vehicle: Vehicle }) {
  return (
    <>
      <h3>車両情報</h3>
      <dl>
        <dt>メーカー</dt>
        <dd>{vehicle.manufacturer}</dd>
        <dt>車種</dt>
        <dd>{vehicle.vehicleName}</dd>
        <dt>型式</dt>
        <dd>{vehicle.modelCode}</dd>
        <dt>車台番号</dt>
        <dd>{vehicle.chassisNumber}</dd>
      </dl>
      {vehicle.recalls.length > 0 && (
        <>
          <h3>リコール情報（{vehicle.recalls.length}件）</h3>
          {vehicle.recalls.map((recall) => (
            <div className="recall" key={recall.recallNumber}>
              <dl>
                <dt>リコール届出番号</dt>
                <dd>{recall.recallNumber}</dd>
                <dt>届出日</dt>
                <dd>{formatDate(recall.notificationDate)}</dd>
                <dt>不具合部位</dt>
                <dd>{recall.component}</dd>
                <dt>不具合の概要</dt>
                <dd>{recall.summary}</dd>
                <dt>改善措置</dt>
                <dd>{recall.remedy}</dd>
                <dt>改修状況</dt>
                <dd className={`status ${recall.repairStatus === "NOT_REPAIRED" ? "danger" : "ok"}`}>
                  {repairStatusLabel[recall.repairStatus]}
                </dd>
              </dl>
            </div>
          ))}
        </>
      )}
    </>
  );
}
