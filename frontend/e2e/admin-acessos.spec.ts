import { test, expect, mockAdminRoutes, gotoAdminLoggedIn, abrirSecaoAdmin } from "./helpers/fixtures"

// Controle de Acessos (2026-12-29). Dados fictícios.
const base = { tipo: "colaborador", unidade: null, titular_id: null, gmail: null, telefone: null, omie_usuario: null, observacao: null, rev_titan_em: null, rev_omie_em: null, rev_chamados_em: null, rev_equipamento_em: null, desligado_em: null, equipamentos: [], chamados: null }
const pessoas = () => [
  { ...base, id: "c1", nome: "Pessoa Exemplo", email: "pessoa@exemplo.com", cargo: "Analista", setor: "RH", titan_situacao: "ativo", titan_nivel: 2, omie_situacao: null, omie_grupo: null,
    equipamentos: [{ id: "e4", tipo: "notebook", tombamento: "I 0100", identificacao: "EXEMPLO-01", marca: "Positivo", modelo: "Vision", anydesk: "123456789" }], chamados: { nome: "Pessoa Exemplo", ativo: true } },
  { ...base, id: "c2", tipo: "setorial", nome: "Conta Exemplo", email: "conta@exemplo.com", cargo: null, setor: "Compras", titan_situacao: "suspenso", titan_nivel: 1, omie_situacao: "ativo", omie_grupo: "Administrador" },
  { ...base, id: "c3", nome: "Outra Pessoa", email: null, cargo: "Auxiliar", setor: "Compras", unidade: "Escritório", titan_situacao: null, titan_nivel: null, omie_situacao: null, omie_grupo: null },
  { ...base, id: "c4", tipo: "conta", titular_id: "c1", nome: "Conta extra", email: "extra@exemplo.com", cargo: null, setor: null, titan_situacao: "ativo", titan_nivel: 1, omie_situacao: null, omie_grupo: null },
]

const json = { contentType: "application/json", headers: { "access-control-allow-origin": "*" } }

async function abrir(page: import("@playwright/test").Page, lista: Record<string, unknown>[] = pessoas()) {
  await mockAdminRoutes(page, {})
  const enviados: { url: string; corpo: Record<string, unknown> }[] = []
  await page.route(/\/admin\/colaboradores(\/.*)?$/, (route) => {
    const req = route.request()
    if (req.method() === "OPTIONS") return route.fallback()
    if (req.method() === "POST") {
      enviados.push({ url: req.url(), corpo: req.postDataJSON() })
      return route.fulfill({ status: 200, ...json, body: JSON.stringify({ ok: true }) })
    }
    const corpo = req.url().endsWith("/eventos") ? { eventos: [] } : { colaboradores: lista }
    return route.fulfill({ status: 200, ...json, body: JSON.stringify(corpo) })
  })
  await gotoAdminLoggedIn(page)
  await abrirSecaoAdmin(page, "Controle de Acessos")
  return enviados
}

test.describe("Controle de Acessos", () => {
  test("lista, marca o que precisa revisar e filtra por grupo e busca", async ({ page }) => {
    await abrir(page)
    await expect(page.getByText("4 fichas")).toBeVisible()
    await expect(page.getByText("Conta institucional é Administrador no OMIE")).toBeVisible()
    await page.getByRole("button", { name: /^Revisar 1$/ }).click()
    await expect(page.getByText("1 de 4 fichas")).toBeVisible()
    await page.getByRole("button", { name: /^Todos 4$/ }).click()
    await page.getByPlaceholder(/Buscar por nome/).fill("exemplo-01")
    await expect(page.getByText("1 de 4 fichas")).toBeVisible()
  })

  test("editar manda só o que mudou; desligamento pede confirmação", async ({ page }) => {
    const enviados = await abrir(page)
    await page.getByRole("button", { name: /Pessoa Exemplo/ }).first().click()
    const dialogo = page.getByRole("dialog")
    await dialogo.getByLabel("Cargo").click()
    await page.getByRole("option", { name: "Coordenação" }).click()
    await dialogo.getByRole("button", { name: "Salvar" }).click()
    await expect(dialogo).toHaveCount(0)
    expect(enviados.at(-1)?.corpo).toEqual({ cargo: "Coordenação" })

    await page.getByRole("button", { name: /Pessoa Exemplo/ }).first().click()
    await dialogo.getByRole("tab", { name: "Vínculos" }).click()
    await expect(dialogo.getByRole("link", { name: "Conectar" })).toHaveAttribute("href", "anydesk:123456789")
    page.once("dialog", (d) => d.accept())
    await dialogo.getByRole("button", { name: "Registrar desligamento" }).click()
    await expect.poll(() => enviados.at(-1)?.corpo).toEqual({ desligado: true })
  })

  test("contas da pessoa: mostra a adicional, abre a ficha dela e passa a principal adiante", async ({ page }) => {
    const enviados = await abrir(page)
    await page.getByRole("button", { name: /Pessoa Exemplo/ }).first().click()
    const dialogo = page.getByRole("dialog")
    await dialogo.getByRole("tab", { name: "Vínculos" }).click()
    await dialogo.getByLabel(/Passar a conta principal/).click()
    await page.getByRole("option", { name: "Outra Pessoa" }).click()
    page.once("dialog", (d) => d.accept())
    await dialogo.getByRole("button", { name: "Passar conta" }).click()
    await expect.poll(() => enviados.at(-1)).toMatchObject({ corpo: { para: "c3" }, url: expect.stringContaining("/admin/colaboradores/c1/passar-conta") })
    await expect(dialogo.getByRole("status")).toContainText("redefina a senha")
    await dialogo.getByRole("button", { name: "extra@exemplo.com" }).click()
    await expect(dialogo.getByLabel("Nome")).toHaveValue("Conta extra")
    await expect(dialogo.getByLabel(/^Titular/)).toContainText("Pessoa Exemplo")
  })

  test("atalho da ficha abre a máquina no Inventário, e de lá volta para a pessoa", async ({ page }) => {
    await abrir(page)
    await page.route(/\/admin\/equipamentos$/, (route) => route.request().method() !== "GET" ? route.fallback() : route.fulfill({ status: 200, ...json, body: JSON.stringify({ equipamentos: [{ id: "e4", tombamento: "I 0100", tipo: "notebook", marca: "Positivo", modelo: "Vision", origem: "patrimonio", setor: 2, status: "ativo", responsavel: "Pessoa Exemplo", pessoas: '["p1"]', chamadosTotal: 0, chamadosAbertos: 0 }] }) }))
    await page.getByRole("button", { name: /Pessoa Exemplo/ }).first().click()
    const dialogo = page.getByRole("dialog")
    await dialogo.getByRole("tab", { name: "Vínculos" }).click()
    await dialogo.getByRole("button", { name: /EXEMPLO-01/ }).click()
    await expect(dialogo.getByLabel("Tombamento (etiqueta)")).toHaveValue("I 0100")
    await expect(dialogo.getByRole("button", { name: "Ver ficha" })).toBeVisible()
  })

  test("CSV do Titan: mostra as diferenças e grava sem usar o e-mail cortado", async ({ page }) => {
    const enviados = await abrir(page)
    await page.getByRole("button", { name: "Atualizar por CSV" }).click()
    const dialogo = page.getByRole("dialog")
    const csv = [
      "Nome Completo;Cargo;Setor;E-mail Corporativo;Alias;Anydesk;Telefone;Situação;Nível de Acesso;Ambiente;Observações",
      "Pessoa Exemplo;Analista;RH;pessoa@exem...;;;;Suspenso;Nível 3;;",
      "Gente Fora;;;outra@exem...;;;;Ativo;Nível 1;;",
    ].join("\n")
    await dialogo.getByLabel("Arquivo exportado do Titan ou do OMIE").setInputFiles({ name: "titan.csv", mimeType: "text/csv", buffer: Buffer.from(csv, "utf-8") })
    await expect(dialogo.getByText("Titan: 1 ficha(s) com diferença")).toBeVisible()
    await expect(dialogo.getByText("Situação no Titan: de Ativo para Suspenso")).toBeVisible()
    await expect(dialogo.getByText(/ficaram de fora: 1/)).toBeVisible()
    await dialogo.getByRole("button", { name: "Gravar 1" }).click()
    await expect(dialogo.getByRole("status")).toContainText("1 gravadas")
    expect(enviados).toHaveLength(1)
    expect(enviados[0].url).toContain("/admin/colaboradores/c1")
    expect(enviados[0].corpo).toEqual({ titan_situacao: "suspenso", titan_nivel: 3 })
  })
})
