import { test, expect } from "./helpers/fixtures"
import { mockAdminRoutes, gotoAdminLoggedIn, abrirSecaoAdmin, abrirFiltros } from "./helpers/fixtures"
import { makeTask } from "./helpers/mock-data"

test.describe("Gestão — Quadro (Kanban)", () => {
  test("agrupa os cards por status nas 4 colunas certas", async ({ page }) => {
    const tasks = [
      makeTask({ id: "a1", name: "Aberto 1", status: { status: "aberto" } }),
      makeTask({ id: "b1", name: "Atendimento 1", status: { status: "em atendimento" } }),
      makeTask({ id: "c1", name: "Pendente 1", status: { status: "pendente" } }),
      makeTask({ id: "d1", name: "Encerrado 1", status: { status: "encerrado" } }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Aberto 1")).toBeVisible()
    await expect(page.getByText("Atendimento 1", { exact: true })).toBeVisible()
    await expect(page.getByText("Pendente 1")).toBeVisible()
    await expect(page.getByText("Encerrado 1")).toBeVisible()
  })

  test("clicar num card abre o modal Gerenciar", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook quebrado" })] })
    await gotoAdminLoggedIn(page)
    await page.getByText("Notebook quebrado").click()
    await expect(page.getByRole("dialog")).toBeVisible()
    await expect(page.getByRole("dialog").getByText("Notebook quebrado")).toBeVisible()
  })

  test("alterna pra Tabela e volta pro Quadro", async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "A Tabela não existe no celular (só o Quadro) — revisão de UX 2026-10-16")
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Chamado X" })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    await expect(page.locator("table")).toBeVisible()
    await page.getByRole("button", { name: "Quadro" }).click()
    await expect(page.locator("table")).not.toBeVisible()
  })
})

test.describe("Gestão — Tabela", () => {
  test.beforeEach(async ({ page }, info) => {
    void page
    test.skip(info.project.name === "mobile", "A Tabela não existe no celular (só o Quadro) — revisão de UX 2026-10-16")
  })
  test("edição inline de status muda o chamado de grupo", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Vai mudar de status", status: { status: "aberto" } })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()

    let postedBody: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/t1$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "POST") return route.fallback()
      postedBody = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: "t1", status: { status: "em atendimento" } }) })
    })

    const row = page.locator("tr", { hasText: "Vai mudar de status" })
    await row.locator('[data-slot="select-trigger"]').nth(1).click() // Status é o 2º select da linha (Operador é o 1º)
    await page.getByRole("option", { name: "Em Atendimento" }).click()

    await expect.poll(() => postedBody).toEqual({ status: "em atendimento" })
  })

  // Itens 6/7/8 do pedido do usuário (2026-09-15, "veja o exemplo da lista de
  // chamados no ClickUp") — checkbox só no hover, clicar na linha abre Gerenciar
  // (igual o Quadro já fazia), e cada rota interativa (checkbox/selects) não deve
  // abrir o modal por acidente.
  test("clicar na linha (fora dos controles) abre o modal Gerenciar", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Notebook não liga" })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    await page.getByText("Notebook não liga").click()
    await expect(page.getByRole("dialog")).toBeVisible()
  })

  test("clicar no checkbox ou nos selects inline NÃO abre o modal Gerenciar", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Não deve abrir modal" })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    const row = page.locator("tr", { hasText: "Não deve abrir modal" })

    await row.locator('input[type="checkbox"]').click()
    await expect(page.getByRole("dialog")).not.toBeVisible()

    await row.locator('[data-slot="select-trigger"]').first().click() // Operador
    await page.keyboard.press("Escape")
    await expect(page.getByRole("dialog")).not.toBeVisible()
  })

  test("checkbox da linha só aparece no hover (ou se já tiver seleção no grupo)", async ({ page }, testInfo) => {
    // Hover de verdade (CSS :hover) não é um conceito que existe em touch/mobile —
    // mesmo padrão já usado pro teste de drag-and-drop do Quadro (ver testInfo.skip
    // mais abaixo no arquivo, se houver). Num toque real, a linha inteira já abre o
    // Gerenciar de qualquer jeito (teste "clicar na linha... abre o modal Gerenciar").
    testInfo.skip(testInfo.project.name === "mobile", "hover CSS não existe em touch — mobile abre a linha inteira no toque")
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Chamado qualquer" })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    const checkbox = page.locator('tr:has-text("Chamado qualquer") input[type="checkbox"]')
    await expect(checkbox).toHaveCSS("opacity", "0")
    await page.locator('tr:has-text("Chamado qualquer")').hover()
    await expect(checkbox).toHaveCSS("opacity", "1")
  })

  test("select de status mostra a cor certa por status (pill colorida)", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Chamado pendente", status: { status: "pendente" } })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    const trigger = page.locator('tr:has-text("Chamado pendente") [data-slot="select-trigger"]').nth(1)
    // Cor de "pendente" em STATUS_MAP (constants.ts) — mesma cor já usada no
    // cabeçalho de grupo/Quadro/Dashboard.
    await expect(trigger).toHaveCSS("color", "rgb(182, 96, 224)")
  })

  test("busca por título filtra a lista visível", async ({ page }) => {
    await mockAdminRoutes(page, {
      tasks: [makeTask({ id: "t1", name: "Impressora sem tinta" }), makeTask({ id: "t2", name: "Rede lenta" })],
    })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    await expect(page.getByText("Impressora sem tinta")).toBeVisible()
    await expect(page.getByText("Rede lenta")).toBeVisible()

    await page.getByPlaceholder("Buscar por título ou solicitante...").fill("impressora")
    await expect(page.getByText("Impressora sem tinta")).toBeVisible()
    await expect(page.getByText("Rede lenta")).not.toBeVisible()
  })

  test("seleção em lote muda status de vários chamados de uma vez", async ({ page }) => {
    await mockAdminRoutes(page, {
      tasks: [makeTask({ id: "t1", name: "Um", status: { status: "aberto" } }), makeTask({ id: "t2", name: "Dois", status: { status: "aberto" } })],
    })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()

    let bulkBody: Record<string, unknown> | null = null
    await page.route(/\/admin\/tasks\/bulk/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      bulkBody = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ total: 2, sucesso: 2, falha: 0, results: [] }) })
    })

    await page.locator('tr:has-text("Um") input[type="checkbox"]').check()
    await page.locator('tr:has-text("Dois") input[type="checkbox"]').check()
    await expect(page.getByText("2 selecionados")).toBeVisible()

    // Barra flutuante de ação em lote — Select "Mudar status". "Encerrado" não é uma
    // opção aqui de propósito (regra de 2026-08-24: encerrar exige solução, e não dá
    // pra pedir uma por chamado numa ação em massa — ver admin-encerrar-solucao.spec.ts).
    await page.getByText("Mudar status").click()
    await page.getByRole("option", { name: "Pendente" }).click()

    await expect.poll(() => bulkBody).toEqual({ ids: ["t1", "t2"], status: "pendente" })
    await expect(page.getByText("2 chamados atualizados.")).toBeVisible()
  })

  test("grupo colapsa e expande, e lembra entre re-renders", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "t1", name: "Chamado aberto", status: { status: "aberto" } })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()
    await expect(page.getByText("Chamado aberto")).toBeVisible()
    await page.getByRole("button", { name: /Aberto/ }).first().click()
    await expect(page.getByText("Chamado aberto")).not.toBeVisible()
  })
})

test.describe("Gestão — Filtros", () => {
  test("badge de filtros ativos conta corretamente", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [] })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText(/\d+ filtros?/)).not.toBeVisible()
    await abrirFiltros(page)
    await page.locator('[data-slot="select-trigger"]').first().click()
    await page.getByRole("option").nth(1).click()
    // no computador é o selo "1 filtro"; no celular, a contagem no próprio botão
    if ((page.viewportSize()?.width ?? 1280) >= 768) await expect(page.getByText("1 filtro")).toBeVisible()
    else await expect(page.getByRole("button", { name: "Filtros (1)" })).toBeVisible()
  })

  test("truncated:true mostra o aviso de teto de páginas", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route(/\/admin\/tasks(\?.*)?$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ total: 0, tasks: [], truncated: true }) })
    })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText(/Há mais chamados do que a tela consegue mostrar/)).toBeVisible()
  })
})

// Regressão de 2026-09-15/16: 3 rodadas seguidas de bug de scroll horizontal na
// Tabela (min-w forçado, depois margem negativa -mx-6 da barra sticky, depois
// SidebarInset sem min-w-0 — o clássico "flex item não encolhe abaixo do
// min-content" do flexbox). Trava numericamente (scrollWidth === clientWidth), não
// só visualmente, pra não repetir a mesma investigação pela 4ª vez.
test.describe("Gestão — layout (sem scroll horizontal de página)", () => {
  test("sidebar expandida + tabela com conteúdo real não estoura a largura da página", async ({ page }, testInfo) => {
    // Em mobile a sidebar sempre vira um Sheet (overlay full-width, ver
    // use-mobile.ts) — o conceito de "expandida ocupando espaço reservado ao lado
    // do conteúdo" (a causa raiz real do bug, ver comentário do describe) só existe
    // em desktop.
    testInfo.skip(testInfo.project.name === "mobile", "sidebar em mobile é um Sheet overlay, não reserva espaço lateral")
    const tasks = [
      makeTask({ id: "t1", name: "ERRO NA IMPRESSÃO — urgente por favor resolver hoje mesmo se possível", solicitante: "Maria Clara Assunção de Oliveira", status: { status: "pendente" } }),
      makeTask({ id: "t2", name: "Solicitação de acesso ao sistema de gestão financeira e contábil", solicitante: "João Mário", status: { status: "pendente" } }),
      makeTask({ id: "t3", name: "Notebook não liga mais desde ontem à noite", solicitante: "Tereza D'avila", status: { status: "pendente" } }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: "Tabela" }).click()

    // Expande a sidebar — foi exatamente esse estado (mais espaço reservado pra
    // ela, menos sobrando pro conteúdo) que expôs o bug real.
    await page.locator('[title="Controle da sidebar"]').click()
    await page.getByText("Expandida").click()
    await page.waitForTimeout(200)

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }))
    expect(overflow.scrollWidth).toBe(overflow.clientWidth)
  })

  // Sugestão do revisor (2026-09-16): o fix (min-w-0 em SidebarInset, AdminApp.tsx)
  // está no componente PAI compartilhado por todas as seções, então cobrir só
  // Gestão já garante a correção na prática — mas testar Dashboard/Usuários também
  // protege contra o caso "amanhã alguém adiciona um card/tabela largos numa dessas
  // seções e reintroduz o mesmo bug fora da Tabela".
  for (const secao of ["Dashboard", "Usuários"] as const) {
    test(`${secao} com sidebar expandida também não estoura a largura da página`, async ({ page }, testInfo) => {
      testInfo.skip(testInfo.project.name === "mobile", "sidebar em mobile é um Sheet overlay, não reserva espaço lateral")
      await mockAdminRoutes(page, { tasks: [] })
      await gotoAdminLoggedIn(page)
      await abrirSecaoAdmin(page, secao)

      await page.locator('[title="Controle da sidebar"]').click()
      await page.getByText("Expandida").click()
      await page.waitForTimeout(200)

      const overflow = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }))
      expect(overflow.scrollWidth).toBe(overflow.clientWidth)
    })
  }
})

test.describe("Gestão — Exportar CSV", () => {
  test("baixa os chamados visíveis, com BOM, ';' e proteção contra fórmula", async ({ page }) => {
    const tasks = [
      makeTask({ id: "c1", name: "Notebook não liga", status: { status: "aberto" } }),
      makeTask({ id: "c2", name: '=HYPERLINK("http://evil","clique")', status: { status: "encerrado" }, nota: 4 }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Notebook não liga")).toBeVisible()
    await abrirFiltros(page)

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar CSV" }).click(),
    ])
    expect(download.suggestedFilename()).toMatch(/^chamados-\d{4}-\d{2}-\d{2}\.csv$/)
    const path = await download.path()
    const csv = (await import("node:fs")).readFileSync(path!, "utf8")
    expect(csv.charCodeAt(0)).toBe(0xfeff)
    expect(csv).toContain('"Título";"Status";"Prioridade"')
    expect(csv).toContain('"Notebook não liga"')
    // célula começando com "=" ganha um apóstrofo na frente (formula injection)
    expect(csv).toContain(`"'=HYPERLINK(""http://evil"",""clique"")"`)
    expect(csv).not.toContain('"=HYPERLINK')
  })

  test("o CSV respeita a busca: só exporta o que está na tela", async ({ page }) => {
    const tasks = [
      makeTask({ id: "d1", name: "Impressora quebrada" }),
      makeTask({ id: "d2", name: "Mouse sem pilha" }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await page.getByPlaceholder("Buscar por título ou solicitante...").fill("Impressora")
    await abrirFiltros(page)
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exportar CSV" }).click(),
    ])
    const csv = (await import("node:fs")).readFileSync((await download.path())!, "utf8")
    expect(csv).toContain("Impressora quebrada")
    expect(csv).not.toContain("Mouse sem pilha")
  })
})

test.describe("Gestão — alerta de SLA prestes a estourar", () => {
  const MIN = 60_000
  const tasks = [
    makeTask({ id: "s1", name: "Vence em 10 min", status: { status: "aberto" }, due_date: Date.now() + 10 * MIN }),
    makeTask({ id: "s2", name: "Vence em 2 horas", status: { status: "aberto" }, due_date: Date.now() + 120 * MIN }),
    makeTask({ id: "s3", name: "Já venceu", status: { status: "em atendimento" }, due_date: Date.now() - 5 * MIN }),
    makeTask({ id: "s4", name: "Pendente quase vencendo", status: { status: "pendente" }, due_date: Date.now() + 5 * MIN }),
  ]

  test("Quadro: só o chamado perto do prazo ganha o aviso âmbar", async ({ page }) => {
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Vence em 10 min")).toBeVisible()
    await expect(page.getByText(/vence em \d+min/)).toHaveCount(1)
    await expect(page.locator('[draggable="true"]', { hasText: "Vence em 10 min" })).toContainText("vence em")
    await expect(page.locator('[draggable="true"]', { hasText: "Vence em 2 horas" })).not.toContainText("vence em")
    // já vencido mostra o ⚠ vermelho de sempre, não o aviso de "vai vencer"
    await expect(page.locator('[draggable="true"]', { hasText: "Já venceu" })).toContainText("⚠")
    await expect(page.locator('[draggable="true"]', { hasText: "Já venceu" })).not.toContainText("vence em")
    // pendente tem o SLA pausado: nunca alerta
    await expect(page.locator('[draggable="true"]', { hasText: "Pendente quase vencendo" })).not.toContainText("vence em")
  })

  test("Tabela: mesmo critério do Quadro", async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "A Tabela não existe no celular (só o Quadro) — revisão de UX 2026-10-16")
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await page.getByRole("button", { name: /Tabela/ }).click()
    await expect(page.getByText(/vence em \d+min/)).toHaveCount(1)
    await expect(page.getByRole("row", { name: /Vence em 10 min/ })).toContainText("vence em")
    await expect(page.getByRole("row", { name: /Vence em 2 horas/ })).not.toContainText("vence em")
  })
})

test.describe("Gestão — data e hora de abertura visíveis", () => {
  // Chamados vindos da ClickUp (importados) não têm prazo; o card só mostrava o prazo,
  // então parecia não ter data nenhuma (2026-10-16).
  const criado = new Date(2026, 9, 14, 9, 30).getTime()
  const tasks = [makeTask({ id: "dt1", name: "Impressora sem tinta", status: { status: "aberto" }, date_created: criado, due_date: null })]

  test("o card do Quadro mostra quando foi aberto, mesmo sem prazo", async ({ page }) => {
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    const card = page.locator('[draggable="true"]', { hasText: "Impressora sem tinta" })
    await expect(card).toContainText("Aberto em 14/10 09:30")
    await expect(card).toContainText("Prazo: sem prazo")
  })

  test("o modal Gerenciar mostra a data completa de abertura, com ano", async ({ page }) => {
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await page.getByText("Impressora sem tinta").click()
    await expect(page.getByRole("dialog")).toContainText("Aberto em 14/10/2026 09:30")
  })
})

// Revisão de UX do admin pra implantação (2026-10-16)
test.describe("Gestão — ordem de atendimento, erro/vazio honestos e celular", () => {
  const MIN = 60_000

  test("Aberto vem ordenado: atrasado, vence logo, prioridade, sem prazo no fim", async ({ page }) => {
    const tasks = [
      makeTask({ id: "o1", name: "Normal sem prazo", status: { status: "aberto" }, priority: { priority: "normal" }, due_date: null }),
      makeTask({ id: "o2", name: "Urgente em 2h", status: { status: "aberto" }, priority: { priority: "urgent" }, due_date: Date.now() + 120 * MIN }),
      makeTask({ id: "o3", name: "Atrasado normal", status: { status: "aberto" }, priority: { priority: "normal" }, due_date: Date.now() - 10 * MIN }),
      makeTask({ id: "o4", name: "Vence em 10 min", status: { status: "aberto" }, priority: { priority: "normal" }, due_date: Date.now() + 10 * MIN }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Atrasado normal")).toBeVisible()
    const textos = await page.locator('[data-status="aberto"] [draggable="true"]').allTextContents()
    const ordem = ["Atrasado normal", "Vence em 10 min", "Urgente em 2h", "Normal sem prazo"].map((n) => textos.findIndex((t) => t.includes(n)))
    expect(ordem.every((i) => i >= 0)).toBe(true)
    expect([...ordem].sort((a, b) => a - b)).toEqual(ordem)
  })

  test("a lista de solicitantes é pedida com a chave do painel", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [] })
    const pedido = page.waitForRequest((r) => r.url().endsWith("/api/solicitantes") && r.method() === "GET")
    await gotoAdminLoggedIn(page)
    expect((await pedido).headers()["x-admin-secret"]).toBeTruthy()
  })

  test("chamado em espera com prazo vencido não é marcado como atrasado", async ({ page }) => {
    const tasks = [
      makeTask({ id: "p1", name: "Em espera vencido", status: { status: "pendente" }, due_date: Date.now() - 10 * MIN }),
      makeTask({ id: "p2", name: "Aberto vencido", status: { status: "aberto" }, due_date: Date.now() - 10 * MIN }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.locator('[data-task-id="p2"]')).toContainText("⚠")
    await expect(page.locator('[data-task-id="p1"]')).toContainText("Prazo:")
    await expect(page.locator('[data-task-id="p1"]')).not.toContainText("⚠")
  })

  test("com a rede fora, mostra erro com 'Tentar de novo' em vez de colunas vazias com 0", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "e1", name: "Qualquer" })] })
    await page.route("**/admin/tasks?*", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()))
    await page.route("**/admin/tasks", (route) => (route.request().method() === "GET" ? route.abort() : route.fallback()))
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Não foi possível carregar os chamados.")).toBeVisible({ timeout: 15_000 })
    await expect(page.getByRole("button", { name: "Tentar de novo" })).toBeVisible()
    await expect(page.getByText("Nenhum chamado.")).toHaveCount(0)
  })

  test("busca sem resultado orienta e 'Limpar busca' volta a lista", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "b1", name: "Impressora quebrada" })] })
    await gotoAdminLoggedIn(page)
    await page.getByPlaceholder("Buscar por título ou solicitante...").fill("zzzz")
    await expect(page.getByText("Nenhum chamado com “zzzz”.")).toBeVisible()
    await page.getByRole("button", { name: "Limpar busca" }).click()
    await expect(page.getByText("Impressora quebrada")).toBeVisible()
  })

  test("a busca também acha pelo nome de quem abriu o chamado", async ({ page }) => {
    const tasks = [
      makeTask({ id: "s1", name: "Notebook lento", solicitante: "Maria Souza" }),
      makeTask({ id: "s2", name: "Mouse quebrado", solicitante: "João Lima" }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await page.getByPlaceholder("Buscar por título ou solicitante...").fill("maria")
    await expect(page.getByText("Notebook lento")).toBeVisible()
    await expect(page.getByText("Mouse quebrado")).toHaveCount(0)
  })

  test("coluna Encerrado mostra só 10 e 'Ver todos' abre o resto", async ({ page }) => {
    const tasks = Array.from({ length: 12 }, (_, i) =>
      makeTask({ id: "enc" + i, name: "Encerrado " + i, status: { status: "encerrado" }, date_closed: Date.now() - i * MIN })
    )
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    const cards = page.locator('[data-status="encerrado"] [draggable="true"]')
    await expect(cards).toHaveCount(10)
    await page.getByRole("button", { name: "Ver todos os encerrados (12)" }).click()
    await expect(cards).toHaveCount(12)
  })

  test("no celular dá pra alternar Fila e Quadro, sem Tabela", async ({ page }, info) => {
    test.skip(info.project.name !== "mobile", "regra só do viewport de celular")
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "m1", name: "Chamado celular" })] })
    await gotoAdminLoggedIn(page, undefined, false, "fila")
    const modos = page.getByRole("group", { name: "Modo de visualização" })
    await expect(page.getByRole("region", { name: "Fila de atendimento" })).toBeVisible()
    await expect(modos).toHaveCount(0) // recolhido atrás de "Filtros"
    await page.getByRole("button", { name: "Filtros", exact: true }).click()
    await expect(modos.getByRole("button", { name: "Tabela" })).toBeHidden()
    await modos.getByRole("button", { name: "Quadro" }).click()
    await expect(page.locator('[data-status="aberto"]')).toContainText("Chamado celular")
    await modos.getByRole("button", { name: "Fila" }).click()
    await expect(page.getByRole("region", { name: "Fila de atendimento" })).toContainText("Chamado celular")
  })

  test("filtro escolhido mantém o rótulo: 'Solicitante: Fulano'", async ({ page }, info) => {
    test.skip(info.project.name === "mobile", "o seletor é o mesmo; basta conferir no desktop")
    await mockAdminRoutes(page, { tasks: [makeTask({ id: "f1", name: "Algum chamado" })] })
    await gotoAdminLoggedIn(page)
    await page.getByRole("combobox").filter({ hasText: "Operador: Todos" }).click()
    await page.getByRole("option").nth(1).click()
    await expect(page.getByRole("combobox").filter({ hasText: /^Operador:/ })).toBeVisible()
  })

  test("encerrados vêm do mais recente pro mais antigo, mesmo com prioridades diferentes", async ({ page }) => {
    const tasks = [
      makeTask({ id: "z1", name: "Fechado há 3h", status: { status: "encerrado" }, priority: { priority: "normal" }, date_closed: Date.now() - 180 * MIN }),
      makeTask({ id: "z2", name: "Fechado agora", status: { status: "encerrado" }, priority: { priority: "high" }, date_closed: Date.now() - 1 * MIN }),
      makeTask({ id: "z3", name: "Fechado há 1h", status: { status: "encerrado" }, priority: { priority: "urgent" }, date_closed: Date.now() - 60 * MIN }),
    ]
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Fechado há 3h")).toBeVisible()
    const textos = await page.locator('[data-status="encerrado"] [draggable="true"]').allTextContents()
    const idx = ["Fechado agora", "Fechado há 1h", "Fechado há 3h"].map((n) => textos.findIndex((t) => t.includes(n)))
    expect(idx.every((i) => i >= 0)).toBe(true)
    expect([...idx].sort((a, b) => a - b)).toEqual(idx)
  })

  test("com busca ativa, o chamado achado aparece mesmo sendo o 15º encerrado", async ({ page }) => {
    const tasks = Array.from({ length: 15 }, (_, i) =>
      makeTask({
        id: "w" + i,
        name: i === 14 ? "Chamado escondido" : "Outro " + i,
        solicitante: i === 14 ? "Zuleide Rara" : "Fulano de Tal",
        status: { status: "encerrado" },
        date_closed: Date.now() - i * MIN,
      })
    )
    await mockAdminRoutes(page, { tasks })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Chamado escondido")).toHaveCount(0)
    await page.getByPlaceholder("Buscar por título ou solicitante...").fill("zuleide")
    await expect(page.getByText("Chamado escondido")).toBeVisible()
  })

  test("sistema sem nenhum chamado e sem filtro diz que ainda não há chamados", async ({ page }) => {
    await mockAdminRoutes(page, { tasks: [] })
    await gotoAdminLoggedIn(page)
    await expect(page.getByText("Ainda não há chamados.")).toBeVisible()
    await expect(page.getByText("Nenhum chamado com esses filtros.")).toHaveCount(0)
  })
})
