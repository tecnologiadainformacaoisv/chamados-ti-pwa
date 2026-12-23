import { test, expect } from "./helpers/fixtures"
import { mockAdminRoutes, gotoAdminLoggedIn } from "./helpers/fixtures"
import { makeTask } from "./helpers/mock-data"

async function abrirModal(page: import("@playwright/test").Page) {
  await page.getByText("Notebook não liga", { exact: false }).first().click()
  await expect(page.getByRole("dialog")).toBeVisible()
}

test.describe("Modal 'Gerenciar' — edição", () => {
  test("salvar status/solução chama POST /admin/tasks/:id com o body certo", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)

    let posted: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/t1$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "POST") return route.fallback()
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "t1" }) })
    })

    await page.getByPlaceholder("Descreva a solução aplicada...").fill("Fonte trocada.")
    await page.getByRole("dialog").locator('[data-slot="select-trigger"]').first().click()
    await page.getByRole("option", { name: "Pendente" }).click()
    await page.getByRole("button", { name: "Salvar" }).click()

    await expect.poll(() => posted).toEqual({ status: "pendente", solucao: "Fonte trocada." })
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("escrever a solução muda o status para Encerrado automaticamente", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    let posted: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/t1$/, (route) => {
      if (route.request().method() !== "POST") return route.fallback()
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "t1" }) })
    })
    await page.getByPlaceholder("Descreva a solução aplicada...").fill("Fonte trocada.")
    await expect(page.getByText("Ao salvar, o chamado será encerrado.")).toBeVisible()
    await page.getByRole("button", { name: "Salvar" }).click()
    await expect.poll(() => posted).toEqual({ status: "encerrado", solucao: "Fonte trocada." })
  })

  test("em chamado Pendente, escrever a solução NÃO muda o status para Encerrado", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga", status: { status: "pendente" } })] })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await page.getByPlaceholder("Descreva a solução aplicada...").fill("aguardando peça")
    await expect(page.getByText("Ao salvar, o chamado será encerrado.")).toHaveCount(0)
    await expect(page.getByRole("dialog").locator('[data-slot="select-trigger"]').first()).toContainText("Pendente")
  })

  test("não toca no operador não manda assigneeId (evita apagar 2º operador)", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga", assignees: [{ id: 170628721 }, { id: 200498355 }] })] })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await expect(page.getByText(/2 operadores atribuídos/)).toBeVisible()

    let posted: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/t1$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "POST") return route.fallback()
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    })
    await page.getByRole("button", { name: "Salvar" }).click()
    await expect.poll(() => posted).not.toBeNull()
    expect(posted!).not.toHaveProperty("assigneeId")
  })

  // Sem teste de "status desconhecido" via UI de propósito — `byStatus` (Kanban/Tabela)
  // já descarta silenciosamente qualquer chamado com status fora dos 4 conhecidos
  // antes dele aparecer em qualquer lista, então não tem card/linha pra clicar e abrir
  // o modal com esse estado (achado do revisor em 2026-08-14, já documentado no
  // CLAUDE.md — caminho defensivo no TaskModal que não é alcançável nesta view hoje).

  test("erro ao salvar mostra alerta e mantém o modal aberto", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await page.route(/\/admin\/tasks\/t1$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "POST") return route.fallback()
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Falha ao salvar no banco." }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await page.getByRole("button", { name: "Salvar" }).click()
    await expect(page.getByText("Falha ao salvar no banco.")).toBeVisible()
    await expect(page.getByRole("dialog")).toBeVisible()
  })

  test("cancelar fecha sem salvar", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await page.getByRole("button", { name: "Cancelar" }).click()
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })
})

// Exclusão de verdade (2026-08-17, pedido do usuário: "fiz uns testes e gostaria de
// excluí-los a partir do admin") — DESTRUTIVA e IRREVERSÍVEL, com confirm() nativo
// antes de chamar o servidor (ver task-modal.tsx).
test.describe("Modal 'Gerenciar' — falar com o solicitante", () => {
  test("mostra e-mail e WhatsApp (só com telefone) com o chamado no texto", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Fulano de Tal", email: "fulano@institutosaovicente.com.br", telefone: "(85) 99999-8888", ativo: 1, created_at: Date.now(), origem: "externo" }] }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    const dialog = page.getByRole("dialog")
    const email = dialog.getByRole("link", { name: "E-mail" })
    await expect(email).toHaveAttribute("href", new RegExp("^mailto:fulano@institutosaovicente[.]com[.]br[?]subject="))
    const wa = dialog.getByRole("link", { name: "WhatsApp" })
    await expect(wa).toHaveAttribute("href", new RegExp("^https://wa[.]me/5585999998888[?]text="))
  })

  test("resposta padrão \"em instantes irei te atender\": vai no WhatsApp e dá pra copiar", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Fulano de Tal", email: "fulano@institutosaovicente.com.br", telefone: "85999998888", ativo: 1, created_at: Date.now(), origem: "externo" }] }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    const dialog = page.getByRole("dialog")
    const href = await dialog.getByRole("link", { name: "WhatsApp" }).getAttribute("href")
    const texto = decodeURIComponent(new URL(href!).searchParams.get("text") ?? "")
    expect(texto).toContain("Olá, Fulano de Tal! Em instantes irei te atender sobre o seu chamado")
    await dialog.getByRole("button", { name: "Copiar resposta" }).click()
    await expect(dialog.getByRole("button", { name: "Copiado!" })).toBeVisible()
    const copiado = await page.evaluate(() => navigator.clipboard.readText())
    expect(copiado).toContain("Em instantes irei te atender")
  })

  test("interno sem telefone: só o link de e-mail", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Fulano de Tal", email: "fulano@institutosaovicente.com.br", ativo: 1, created_at: Date.now() }] }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    const dialog = page.getByRole("dialog")
    await expect(dialog.getByRole("link", { name: "E-mail" })).toBeVisible()
    await expect(dialog.getByRole("link", { name: "WhatsApp" })).toHaveCount(0)
  })
})

test.describe("Modal 'Gerenciar' — exclusão", () => {
  test("confirmar excluir chama POST /admin/tasks/:id/delete e fecha o modal", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)

    let deleteCalled = false
    await page.route(/\/admin\/tasks\/t1\/delete$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      deleteCalled = true
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' })
    })
    page.on("dialog", (d) => d.accept())
    await page.getByRole("button", { name: "Excluir" }).click()

    await expect.poll(() => deleteCalled).toBe(true)
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("cancelar a confirmação não chama o servidor nem fecha o modal", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    let deleteCalled = false
    await page.route(/\/admin\/tasks\/t1\/delete$/, (route) => {
      deleteCalled = true
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    page.on("dialog", (d) => d.dismiss())
    await page.getByRole("button", { name: "Excluir" }).click()
    await page.waitForTimeout(300)
    expect(deleteCalled).toBe(false)
    await expect(page.getByRole("dialog")).toBeVisible()
  })

  // Sugestão de baixa prioridade do revisor (2026-09-11): o backend já cobre
  // exclusão com 2+ operadores/anexos (tests/push-worker.test.js), mas nenhum
  // E2E confirmava que o botão "Excluir" também funciona nesse caso pelo lado
  // do frontend — a UI não depende de quantos operadores/anexos o chamado tem,
  // mas fecha o ciclo ponta-a-ponta em vez de assumir isso.
  test("confirmar excluir funciona também com chamado com múltiplos operadores e anexo", async ({ page }) => {
    await mockAdminRoutes(page, {
      tasks: [
        makeTask({
          id: "t1",
          name: "Notebook não liga",
          assignees: [{ id: 170628721 }, { id: 200498355 }],
          attachments: [{ url: "https://chamados-ti-push.tecnologiadainformacao-isv.workers.dev/api/anexos/anexo-1", title: "print.png", name: "print.png", extension: "png" }],
        }),
      ],
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await expect(page.getByText(/2 operadores atribuídos/)).toBeVisible()

    let deleteCalled = false
    await page.route(/\/admin\/tasks\/t1\/delete$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      deleteCalled = true
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' })
    })
    page.on("dialog", (d) => d.accept())
    await page.getByRole("button", { name: "Excluir" }).click()

    await expect.poll(() => deleteCalled).toBe(true)
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("erro do servidor ao excluir mostra alerta e mantém o modal aberto", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await page.route(/\/admin\/tasks\/t1\/delete$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Não foi possível excluir agora." }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    page.on("dialog", (d) => d.accept())
    await page.getByRole("button", { name: "Excluir" }).click()
    await expect(page.getByText("Não foi possível excluir agora.")).toBeVisible()
    await expect(page.getByRole("dialog")).toBeVisible()
  })
})

test.describe("Modal 'Gerenciar' — histórico e notas", () => {
  test("mostra timeline com evento automático e nota manual", async ({ page }) => {
    const eventos = [
      { id: "e1", chamado_id: "t1", tipo: "status", autor: null, texto: null, de_valor: "aberto", para_valor: "em atendimento", created_at: Date.now() - 60000 },
      { id: "e2", chamado_id: "t1", tipo: "nota", autor: "Operador B", texto: "Já entrei em contato com o solicitante.", de_valor: null, para_valor: null, created_at: Date.now() },
    ]
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })], eventos })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await expect(page.getByText(/Status mudou de/)).toBeVisible()
    await expect(page.getByText("Já entrei em contato com o solicitante.")).toBeVisible()
    await expect(page.getByText("Operador B", { exact: true })).toBeVisible()
  })

  test("mostra os anexos do solicitante e abre o arquivo com a chave de admin", async ({ page }) => {
    const anexos = [{ id: "ax1", name: "print-do-erro.png", size: 10, content_type: "image/png", url: "x" }]
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })], anexos })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    const botao = page.getByRole("button", { name: /print-do-erro\.png/ })
    await expect(botao).toBeVisible()
    const req = page.waitForRequest(/\/admin\/anexos\/ax1$/)
    await page.evaluate(() => { window.open = () => null })
    await botao.click()
    const r = await req
    expect(r.headers()["x-admin-secret"]).toBeTruthy()
  })

  test("adiciona nota nova e ela aparece na lista", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    let notaPostada: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/t1\/eventos/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() === "GET") {
        const eventos = notaPostada ? [{ id: "ev-1", chamado_id: "t1", tipo: "nota", ...notaPostada, de_valor: null, para_valor: null, created_at: Date.now() }] : []
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ eventos }) })
      }
      notaPostada = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ evento: {} }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await expect(page.getByText("Nenhum evento ainda.")).toBeVisible()

    await page.locator('[data-slot="dialog-content"] [data-slot="select-trigger"]').last().click()
    await page.getByRole("option", { name: "Operador B" }).click()
    await page.getByPlaceholder(/Escrever nota interna/).fill("Aguardando peça chegar.")
    await page.getByRole("button", { name: "Adicionar nota" }).click()

    await expect(page.getByText("Aguardando peça chegar.")).toBeVisible()
  })

  test("erro ao adicionar nota mostra alerta (não fica engolido em silêncio)", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await page.route(/\/admin\/tasks\/t1\/eventos/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: '{"eventos":[]}' })
      return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ error: "Erro ao gravar nota." }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirModal(page)
    await page.locator('[data-slot="dialog-content"] [data-slot="select-trigger"]').last().click()
    await page.getByRole("option", { name: "Operador A" }).click()
    await page.getByPlaceholder(/Escrever nota interna/).fill("Teste")
    await page.getByRole("button", { name: "Adicionar nota" }).click()
    await expect(page.getByText("Erro ao gravar nota.")).toBeVisible()
  })
})

// UX 2026-10-19: contexto do chamado no modal e "Quem escreve?" que não precisa ser escolhido toda vez
test.describe("Modal 'Gerenciar' — contexto e autor da nota", () => {
  test("mostra solicitante, setor, tipo e prioridade no cabeçalho", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "c1", name: "Impressora sem tinta", solicitante: "Joana Alves", priority: { priority: "high" } })] })
    await gotoAdminLoggedIn(page)
    await page.getByText("Impressora sem tinta").first().click()
    const dlg = page.getByRole("dialog")
    await expect(dlg.getByText("Joana Alves", { exact: true })).toBeVisible()
    await expect(dlg.getByText("Administrativo")).toBeVisible()
    await expect(dlg.getByText("Notebooks")).toBeVisible()
    await expect(dlg.getByText("Alta", { exact: true })).toBeVisible()
  })

  test("'Quem escreve?' já vem com o atendente do chamado, e dá pra adicionar nota sem escolher", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "c2", name: "Chamado do Operador B", assignees: [{ id: 200498355, username: "Operador B" }] })] })
    let posted: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/c2\/eventos/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: '{"eventos":[]}' })
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ evento: {} }) })
    })
    await gotoAdminLoggedIn(page)
    await page.getByText("Chamado do Operador B").first().click()
    await page.getByPlaceholder(/Escrever nota interna/).fill("Ligar pro solicitante às 15h.")
    await page.getByRole("button", { name: "Adicionar nota" }).click()
    await expect.poll(() => posted).toMatchObject({ autor: "Operador B", texto: "Ligar pro solicitante às 15h." })
  })

  test("lembra a última escolha de 'Quem escreve?' ao abrir outro chamado", async ({ page }) => {
    await mockAdminRoutes(page, {
      tasks: [
        makeTask({ id: "d1", name: "Primeiro chamado", assignees: [{ id: 170628721, username: "Operador A" }] }),
        makeTask({ id: "d2", name: "Segundo chamado", assignees: [{ id: 170628721, username: "Operador A" }] }),
      ],
    })
    await gotoAdminLoggedIn(page)
    await page.getByText("Primeiro chamado").first().click()
    await page.locator('[data-slot="dialog-content"] [data-slot="select-trigger"]').last().click()
    await page.getByRole("option", { name: "Operador B" }).click()
    await page.keyboard.press("Escape")
    await page.getByText("Segundo chamado").first().click()
    await expect(page.locator('[data-slot="dialog-content"] [data-slot="select-trigger"]').last()).toContainText("Operador B")
  })
})
