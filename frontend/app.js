const SUPABASE_URL = "https://rjrrmlqockhbfggnxzju.supabase.co";
const SUPABASE_KEY = "sb_publishable_CVN_7haq9RKa3eOqhQ5UyQ_SpzqwPD-";
const PRECO_KWH = 0.1711; // €/kWh

let chartInstance = null;
let netMeteringChartInstance = null;

async function carregarDados() {
  const url = `${SUPABASE_URL}/rest/v1/leituras_energia?select=*&order=created_at.desc&limit=60`;

  try {
    const res = await fetch(url, {
      cache: "no-store",
      headers: {
        "apikey": SUPABASE_KEY,
        "Authorization": `Bearer ${SUPABASE_KEY}`
      }
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const dados = await res.json();

    if (!dados || dados.length === 0) {
      document.getElementById("ultima-atualizacao").textContent = "Sem leituras registadas";
      return;
    }

    const atual = dados[0];
    atualizarCartoes(atual);

    const historico = dados.reverse();
    atualizarGrafico(historico);
    atualizarGraficoNetMetering(historico);

    carregarCustosPeriodo();
  } catch (err) {
    console.error("Erro ao carregar dados:", err);
    document.getElementById("ultima-atualizacao").textContent = "Erro ao ligar à base de dados";
  }
}

function atualizarCartoes(atual) {
  document.getElementById("val-solar").textContent = `${Math.round(atual.producao_w)} W`;
  document.getElementById("val-casa").textContent = `${Math.round(atual.consumo_casa_w)} W`;

  const cardRede = document.getElementById("card-rede");
  const tituloRede = document.getElementById("titulo-rede");
  const valRede = document.getElementById("val-rede");
  const valRedeEuro = document.getElementById("val-rede-euro");

  cardRede.classList.remove("consumir", "injetar");

  if (atual.rede_w >= 0) {
    tituloRede.textContent = "A Consumir da Rede";
    valRede.textContent = `${Math.round(atual.rede_w)} W`;
    const custoHora = (atual.rede_w / 1000) * PRECO_KWH;
    valRedeEuro.textContent = `${custoHora.toFixed(3).replace(".", ",")} €/h`;
    cardRede.classList.add("consumir");
  } else {
    tituloRede.textContent = "A Injetar na Rede";
    valRede.textContent = `${Math.abs(Math.round(atual.rede_w))} W`;
    valRedeEuro.textContent = "";
    cardRede.classList.add("injetar");
  }

  const rawDate = atual.created_at.endsWith("Z") || atual.created_at.includes("+")
    ? atual.created_at
    : `${atual.created_at}Z`;

  const dataHora = new Date(rawDate).toLocaleTimeString("pt-PT", {
    timeZone: "Europe/Lisbon",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit"
  });
  document.getElementById("ultima-atualizacao").textContent = `Atualizado às ${dataHora}`;

}

function atualizarGrafico(historico) {
  const labels = historico.map(d =>
    new Date(d.created_at).toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" })
  );
  const solar = historico.map(d => d.producao_w);
  const casa = historico.map(d => d.consumo_casa_w);
  const rede = historico.map(d => d.rede_w);

  const ctx = document.getElementById("energiaChart").getContext("2d");

  if (chartInstance) {
    chartInstance.data.labels = labels;
    chartInstance.data.datasets[0].data = solar;
    chartInstance.data.datasets[1].data = casa;
    chartInstance.data.datasets[2].data = rede;
    chartInstance.update();
    return;
  }

  chartInstance = new Chart(ctx, {
    type: "line",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Produção Solar (W)",
          data: solar,
          borderColor: "#eab308",
          backgroundColor: "rgba(234, 179, 8, 0.1)",
          fill: true,
          tension: 0.3,
          pointRadius: 2
        },
        {
          label: "Consumo Casa (W)",
          data: casa,
          borderColor: "#3b82f6",
          tension: 0.3,
          pointRadius: 2
        },
        {
          label: "Rede (W)",
          data: rede,
          borderColor: "#94a3b8",
          borderDash: [5, 5],
          tension: 0.3,
          pointRadius: 2
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: "#94a3b8", maxRotation: 45, autoSkip: true },
          grid: { color: "rgba(255,255,255,0.05)" }
        },
        y: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        }
      },
      plugins: {
        legend: { labels: { color: "#f8fafc", boxWidth: 12 } }
      }
    }
  });
}

function atualizarGraficoNetMetering(historico) {
  const blocos = {};

  historico.forEach(d => {
    const data = new Date(d.created_at);
    const minutosBloco = Math.floor(data.getMinutes() / 15) * 15;
    data.setMinutes(minutosBloco, 0, 0);

    const chave = data.toLocaleTimeString("pt-PT", { hour: "2-digit", minute: "2-digit" });
    if (!blocos[chave]) blocos[chave] = [];
    blocos[chave].push(d.rede_w);
  });

  const labels = Object.keys(blocos);
  const saldos = labels.map(chave => {
    const valores = blocos[chave];
    const soma = valores.reduce((acc, val) => acc + val, 0);
    return Math.round(soma / valores.length);
  });

  const cores = saldos.map(v => (v > 0 ? "rgba(239, 68, 68, 0.8)" : "rgba(34, 197, 94, 0.8)"));
  const ctx = document.getElementById("netMeteringChart").getContext("2d");

  if (netMeteringChartInstance) {
    netMeteringChartInstance.data.labels = labels;
    netMeteringChartInstance.data.datasets[0].data = saldos;
    netMeteringChartInstance.data.datasets[0].backgroundColor = cores;
    netMeteringChartInstance.update();
    return;
  }

  netMeteringChartInstance = new Chart(ctx, {
    type: "bar",
    data: {
      labels: labels,
      datasets: [
        {
          label: "Saldo Líquido 15 min (W)",
          data: saldos,
          backgroundColor: cores,
          borderRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        },
        y: {
          ticks: { color: "#94a3b8" },
          grid: { color: "rgba(255,255,255,0.05)" }
        }
      },
      plugins: {
        legend: { labels: { color: "#f8fafc", boxWidth: 12 } },
        tooltip: {
          callbacks: {
            label: ctx => {
              const val = ctx.raw;
              if (val >= 0) {
                const euros = ((val / 1000) * 0.25 * PRECO_KWH).toFixed(4).replace(".", ",");
                return `Consumo Líquido: ${val} W (${euros} €)`;
              }
              return `Injeção Líquida: ${Math.abs(val)} W (0,0000 €)`;
            }
          }
        }
      }
    }
  });
}

async function carregarCustosPeriodo() {
  const agora = new Date();
  const inicioMes = new Date(agora.getFullYear(), agora.getMonth(), 1);
  const seteDiasAtras = new Date(agora.getTime() - 7 * 24 * 60 * 60 * 1000);
  const dataInicio = seteDiasAtras < inicioMes ? seteDiasAtras : inicioMes;

  try {
    let registos = [];
    let offset = 0;
    const tamanhoPagina = 1000;

    // Paginação automática para ultrapassar o limite de 1000 linhas do Supabase
    while (true) {
      const url = `${SUPABASE_URL}/rest/v1/leituras_energia?select=created_at,producao_w,consumo_casa_w,rede_w&created_at=gte.${dataInicio.toISOString()}&order=created_at.desc&limit=${tamanhoPagina}&offset=${offset}`;
      const res = await fetch(url, {
        cache: "no-store",
        headers: {
          "apikey": SUPABASE_KEY,
          "Authorization": `Bearer ${SUPABASE_KEY}`
        }
      });

      if (!res.ok) break;
      const lote = await res.json();
      registos = registos.concat(lote);

      if (lote.length < tamanhoPagina) break;
      offset += tamanhoPagina;
    }

    const inicioHoje = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate());

    const regHoje = registos.filter(r => new Date(r.created_at) >= inicioHoje);
    const regSemana = registos.filter(r => new Date(r.created_at) >= seteDiasAtras);
    const regMes = registos.filter(r => new Date(r.created_at) >= inicioMes);

    atualizarMetricasPeriodo(regHoje, "dia");
    atualizarMetricasPeriodo(regSemana, "semana");
    atualizarMetricasPeriodo(regMes, "mes");
  } catch (err) {
    console.error("Erro ao calcular custos e acumulados:", err);
  }
}


function atualizarMetricasPeriodo(registos, sufixo) {
  const m = calcularMetricasNetMetering(registos);

  document.getElementById(`val-prod-${sufixo}`).textContent = `${m.producaoKwh.toFixed(2).replace(".", ",")} kWh`;
  document.getElementById(`val-casa-${sufixo}`).textContent = `${m.casaKwh.toFixed(2).replace(".", ",")} kWh`;

  const elSaldo = document.getElementById(`val-rede-${sufixo}`);
  const cardSaldo = document.getElementById(`card-saldo-${sufixo}`);
  cardSaldo.classList.remove("consumir", "injetar");

  const sinal = m.saldoRedeKwh > 0 ? "+" : "";
  elSaldo.textContent = `${sinal}${m.saldoRedeKwh.toFixed(2).replace(".", ",")} kWh`;
  cardSaldo.classList.add(m.saldoRedeKwh >= 0 ? "consumir" : "injetar");

  document.getElementById(`val-custo-${sufixo}`).textContent = `${m.custoEuros.toFixed(2).replace(".", ",")} €`;
}

function calcularMetricasNetMetering(registos) {
  const blocos = {};

  registos.forEach(d => {
    const data = new Date(d.created_at);
    const minutosBloco = Math.floor(data.getMinutes() / 15) * 15;
    data.setMinutes(minutosBloco, 0, 0);

    const chave = data.getTime();
    if (!blocos[chave]) {
      blocos[chave] = { prod: [], casa: [], rede: [] };
    }
    blocos[chave].prod.push(d.producao_w || 0);
    blocos[chave].casa.push(d.consumo_casa_w || 0);
    blocos[chave].rede.push(d.rede_w || 0);
  });

  let producaoKwh = 0;
  let casaKwh = 0;
  let saldoRedeKwh = 0;
  let custoEuros = 0;

  Object.values(blocos).forEach(b => {
    const mediaProd = b.prod.reduce((acc, v) => acc + v, 0) / b.prod.length;
    const mediaCasa = b.casa.reduce((acc, v) => acc + v, 0) / b.casa.length;
    const mediaRede = b.rede.reduce((acc, v) => acc + v, 0) / b.rede.length;

    producaoKwh += (mediaProd / 1000) * 0.25;
    casaKwh += (mediaCasa / 1000) * 0.25;
    saldoRedeKwh += (mediaRede / 1000) * 0.25;

    if (mediaRede > 0) {
      custoEuros += (mediaRede / 1000) * 0.25 * PRECO_KWH;
    }
  });

  return { producaoKwh, casaKwh, saldoRedeKwh, custoEuros };
}

carregarDados();
setInterval(carregarDados, 30000);