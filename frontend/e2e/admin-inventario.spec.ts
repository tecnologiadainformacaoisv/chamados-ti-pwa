import { test, expect } from "./helpers/fixtures"
import { mockAdminRoutes, gotoAdminLoggedIn, abrirSecaoAdmin } from "./helpers/fixtures"

// Inventário de equipamentos (2026-11-23, ideia do estudo do OS800).
const equipamentos = () => [
  { id: "e1", tombamento: "F 0001", tipo: "impressora", marca: "Brother", modelo: "HL-1222", numero_serie: "SN-1", origem: "locado", fornecedor: "Locadora X", setor: 1, local: "Sala 3", status: "ativo", observacao: null, chamadosTotal: 3, chamadosAbertos: 1, chamados30d: 3 },
  { id: "e2", tombamento: "F 0002", tipo: "monitor", marca: "BPC", modelo: "20WV", numero_serie: null, origem: "patrimonio", fornecedor: null, setor: 0, local: "Recepção", status: "manutencao", observacao: null, chamadosTotal: 0, chamadosAbertos: 0 },
  { id: "e3", tombamento: null, tipo: "computador", marca: "Dell", modelo: null, numero_serie: null, origem: "patrimonio", fornecedor: null, setor: null, local: null, status: "reserva", observacao: null, chamadosTotal: 1, chamadosAbertos: 0 },
  { id: "e4", tombamento: "I 0100", tipo: "notebook", marca: "Positivo", modelo: "Vision", numero_serie: null, origem: "patrimonio", fornecedor: null, setor: 2, local: null, status: "ativo", observacao: null, chamadosTotal: 0, chamadosAbertos: 0, identificacao: "EXEMPLO-01", responsavel: "Pessoa Exemplo", responsavel_email: "pessoa@exemplo.com", pessoas: '["p1"]', anydesk: "123456789", municipio: "Fortaleza", ambiente: "externo", padronizado: 0 },
]

// Linha da tabela (computador) ou cartão (celular).
const item = (page: import("@playwright/test").Page, texto: RegExp) => page.locator("tbody tr, main li").filter({ hasText: texto })
// No celular os filtros ficam recolhidos atrás de um botão.
async function abrirFiltros(page: import("@playwright/test").Page) {
  const botao = page.getByRole("button", { name: /^Filtros/ })
  if (await botao.isVisible()) await botao.click()
}

async function abrir(page: import("@playwright/test").Page, lista = equipamentos()) {
  await mockAdminRoutes(page, { equipamentos: lista })
  await gotoAdminLoggedIn(page)
  await abrirSecaoAdmin(page, "Inventário")
}

test.describe("Inventário", () => {
  test("lista os equipamentos com situação, origem e chamados", async ({ page }) => {
    await abrir(page)
    await expect(page.getByText("4 equipamentos")).toBeVisible()
    const card = item(page, /F 0001/)
    await expect(card).toContainText("Brother · HL-1222")
    await expect(card).toContainText("Locado · Locadora X")
    await expect(card).toContainText("1 chamado aberto · 3 no total")
    await expect(item(page, /F 0002/)).toContainText("Em manutenção")
    await expect(item(page, /sem etiqueta/)).toContainText("1 chamado no histórico")
  })

  test("busca ignora acento e os filtros combinam; 'só com chamado aberto' esconde o resto", async ({ page }) => {
    await abrir(page)
    await page.getByPlaceholder(/Buscar por tombamento/).fill("recepcao")
    await expect(page.getByText("1 de 4 equipamentos")).toBeVisible()
    await expect(item(page, /F 0002/)).toBeVisible()
    await page.getByPlaceholder(/Buscar por tombamento/).fill("")
    await abrirFiltros(page)
    await page.getByLabel("Com chamado aberto").check()
    await expect(page.getByText("1 de 4 equipamentos")).toBeVisible()
    await expect(item(page, /F 0001/)).toBeVisible()
    await page.getByPlaceholder(/Buscar por tombamento/).fill("zzzz")
    await expect(page.getByText("Nenhum equipamento com esses filtros.")).toBeVisible()
  })

  test("inventário vazio orienta o que fazer", async ({ page }) => {
    await abrir(page, [])
    await expect(page.getByText(/Nenhum equipamento cadastrado ainda/)).toBeVisible()
  })

  test("cadastrar: envia só o que foi preenchido e o tipo escolhido", async ({ page }) => {
    await abrir(page)
    let enviado: Record<string, unknown> | null = null
    await page.route(/\/admin\/equipamentos$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      enviado = route.request().postDataJSON()
      return route.fulfill({ status: 201, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ id: "novo" }) })
    })
    await page.getByRole("button", { name: "Novo equipamento" }).click()
    const dialogo = page.getByRole("dialog")
    await dialogo.getByLabel("Tombamento (etiqueta)").fill("F 0099")
    await dialogo.getByLabel("Marca").fill("Epson")
    await dialogo.getByRole("button", { name: "Salvar" }).click()
    await expect(dialogo).toHaveCount(0)
    expect(enviado).toMatchObject({ tombamento: "F 0099", marca: "Epson", tipo: "impressora", origem: "patrimonio", status: "ativo", modelo: null, fornecedor: null, setor: null })
  })

  test("erro do servidor (tombamento repetido) aparece no formulário e ele fica aberto", async ({ page }) => {
    await abrir(page)
    await page.route(/\/admin\/equipamentos$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      return route.fulfill({ status: 409, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ error: "já existe um equipamento com esse tombamento" }) })
    })
    await page.getByRole("button", { name: "Novo equipamento" }).click()
    const dialogo = page.getByRole("dialog")
    await dialogo.getByLabel("Tombamento (etiqueta)").fill("F 0001")
    await dialogo.getByRole("button", { name: "Salvar" }).click()
    await expect(dialogo.getByRole("alert")).toContainText("já existe um equipamento com esse tombamento")
  })

  // Outro aparelho pode ter editado a mesma máquina: mandar o formulário inteiro desfazia a edição.
  test("salvar manda só o que foi mudado; sem mudança, não grava nada", async ({ page }) => {
    await abrir(page)
    const enviados: Record<string, unknown>[] = []
    await page.route(/\/admin\/equipamentos\/e1$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      enviados.push(route.request().postDataJSON())
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true }) })
    })
    const dialogo = page.getByRole("dialog")
    await page.getByRole("button", { name: /F 0001/ }).click()
    await dialogo.getByLabel("Local").fill("Sala nova")
    await dialogo.getByRole("button", { name: "Salvar" }).click()
    await expect(dialogo).toHaveCount(0)
    expect(enviados).toEqual([{ local: "Sala nova" }])

    await page.getByRole("button", { name: /F 0001/ }).click()
    await dialogo.getByRole("button", { name: "Salvar" }).click()
    await expect(dialogo).toHaveCount(0)
    expect(enviados).toHaveLength(1)
  })

  test("editar abre preenchido e 'Remover da lista' pede confirmação e manda ativo:false", async ({ page }) => {
    await abrir(page)
    let enviado: Record<string, unknown> | null = null
    await page.route(/\/admin\/equipamentos\/e1$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      enviado = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ ok: true }) })
    })
    await page.getByRole("button", { name: /F 0001/ }).click()
    const dialogo = page.getByRole("dialog")
    await expect(dialogo.getByLabel("Tombamento (etiqueta)")).toHaveValue("F 0001")
    await expect(dialogo.getByLabel("Fornecedor")).toHaveValue("Locadora X")
    page.once("dialog", (d) => d.dismiss())
    await dialogo.getByRole("button", { name: "Remover da lista" }).click()
    expect(enviado).toBeNull()
    page.once("dialog", (d) => d.accept())
    await dialogo.getByRole("button", { name: "Remover da lista" }).click()
    await expect(dialogo).toHaveCount(0)
    expect(enviado).toEqual({ ativo: false })
  })

  test("equipamento com 3 chamados em 30 dias aparece como reincidente e o filtro esconde os outros", async ({ page }) => {
    await abrir(page)
    await expect(item(page, /F 0001/)).toContainText("Reincidente: 3 chamados nos últimos 30 dias")
    await expect(item(page, /F 0002/)).not.toContainText("Reincidente")
    await abrirFiltros(page)
    await page.getByLabel(/Só reincidentes/).check()
    await expect(page.getByText("1 de 4 equipamentos")).toBeVisible()
    await expect(item(page, /F 0002/)).toHaveCount(0)
  })

  test("acha pelo responsável, filtra por tipo e município e oferece o AnyDesk", async ({ page }) => {
    await abrir(page)
    await page.getByPlaceholder(/Buscar por tombamento/).fill("pessoa exemplo")
    await expect(page.getByText("1 de 4 equipamentos")).toBeVisible()
    await page.getByPlaceholder(/Buscar por tombamento/).fill("")
    await page.getByRole("button", { name: /^Impressora 1$/ }).click()
    await expect(page.getByText("1 de 4 equipamentos")).toBeVisible()
    await page.getByRole("button", { name: /^Todos 4$/ }).click()
    await page.getByRole("button", { name: /^Não padronizados 1$/ }).click()
    await expect(item(page, /EXEMPLO-01/)).toBeVisible()
    await expect(item(page, /F 0001/)).toHaveCount(0)
    await page.getByRole("button", { name: /I 0100/ }).click()
    await expect(page.getByRole("dialog").getByRole("link", { name: /Conectar pelo AnyDesk/ })).toHaveAttribute("href", "anydesk:123456789")
  })

  test("campos de computador só aparecem para computador; o que foi digitado vai no envio", async ({ page }) => {
    await abrir(page)
    let enviado: Record<string, unknown> | null = null
    await page.route(/\/admin\/equipamentos$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      enviado = route.request().postDataJSON()
      return route.fulfill({ status: 201, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify({ id: "novo" }) })
    })
    await page.getByRole("button", { name: "Novo equipamento" }).click()
    const dialogo = page.getByRole("dialog")
    await expect(dialogo.getByLabel("Número do AnyDesk")).toHaveCount(0)
    await dialogo.getByLabel("Tipo").click()
    await page.getByRole("option", { name: "Notebook" }).click()
    await dialogo.getByLabel("Número do AnyDesk").fill("987 654 321")
    await expect(dialogo.getByLabel("Setor")).toBeVisible()
    await dialogo.getByLabel("Quem usa", { exact: true }).click()
    await page.getByRole("option", { name: /Pessoa Nova/ }).click()
    await dialogo.getByLabel("Adicionar outra pessoa").click()
    await page.getByRole("option", { name: /Pessoa Exemplo/ }).click()
    // Setor e unidade passam a vir da ficha.
    await expect(dialogo.getByLabel("Setor")).toHaveCount(0)
    await dialogo.getByLabel("Data do inventário").fill("2026-12-29")
    await dialogo.getByRole("button", { name: "Salvar" }).click()
    await expect(dialogo).toHaveCount(0)
    expect(enviado).not.toHaveProperty("setor")
    expect(enviado).toMatchObject({ tipo: "notebook", anydesk: "987 654 321", pessoas: ["p2", "p1"], padronizado: null, inventariado_em: new Date("2026-12-29T12:00:00").getTime() })
  })

  test("filtro que ficou sem resultado se limpa por um botão, e 'Todos' só fica marcado sem filtro", async ({ page }) => {
    await abrir(page)
    await page.getByRole("button", { name: /^Não padronizados 1$/ }).click()
    await expect(page.getByRole("button", { name: /^Todos 4$/ })).toHaveAttribute("aria-pressed", "false")
    await page.getByPlaceholder(/Buscar por tombamento/).fill("zzzz")
    await page.getByRole("button", { name: "Limpar filtros" }).click()
    await expect(page.getByText("4 equipamentos", { exact: true })).toBeVisible()
  })

  test("fechar com alteração não salva pede confirmação; nome sem ficha ligada avisa", async ({ page }) => {
    const lista = equipamentos()
    Object.assign(lista[1], { responsavel: "Alguém" })
    await abrir(page, lista)
    await page.getByRole("button", { name: /F 0002/ }).click()
    const dialogo = page.getByRole("dialog")
    await expect(dialogo.getByRole("status")).toContainText('Anotado como "Alguém", sem ficha ligada')
    await dialogo.getByRole("button", { name: "Deixar de uso comum" }).click()
    page.once("dialog", (d) => d.dismiss())
    await dialogo.getByRole("button", { name: "Cancelar" }).click()
    await expect(dialogo).toBeVisible()
    page.once("dialog", (d) => d.accept())
    await dialogo.getByRole("button", { name: "Cancelar" }).click()
    await expect(dialogo).toHaveCount(0)
  })

  test("histórico mostra as mudanças em português e os chamados ligados", async ({ page }) => {
    await mockAdminRoutes(page, {
      equipamentos: equipamentos(),
      equipamentoEventos: {
        eventos: [{ id: "v1", campo: "status", de_valor: "ativo", para_valor: "manutencao", autor: "Operador B", created_at: 1767225600000 }],
        chamados: [{ id: "c1", numero: 42, name: "Impressora não puxa papel", status: "encerrado", date_created: 1767225600000 }],
      },
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Inventário")
    await page.getByRole("button", { name: /F 0001/ }).click()
    await page.getByRole("tab", { name: "Histórico" }).click()
    const dialogo = page.getByRole("dialog")
    await expect(dialogo).toContainText("Situação: de Ativo para Em manutenção")
    await expect(dialogo).toContainText("Operador B")
    await expect(dialogo).toContainText("#0042")
    await expect(dialogo).toContainText("Mais 2 no total")
  })

  test("exporta em CSV o que está na tela, sem deixar texto virar fórmula", async ({ page }) => {
    const lista = equipamentos()
    lista[0].local = "=1+1"
    await abrir(page, lista)
    await page.getByRole("button", { name: /^Impressora 1$/ }).click()
    const [baixado] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Exportar CSV" }).click()])
    const texto = (await import("node:fs")).readFileSync(await baixado.path(), "utf8")
    expect(texto.trim().split("\r\n")).toHaveLength(2)
    expect(texto).toContain('"\'=1+1"')
  })
})
