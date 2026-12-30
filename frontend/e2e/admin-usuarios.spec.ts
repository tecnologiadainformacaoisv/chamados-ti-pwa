import { test, expect } from "./helpers/fixtures"
import { mockAdminRoutes, gotoAdminLoggedIn, abrirSecaoAdmin } from "./helpers/fixtures"

test.describe("Usuários (gestão de solicitantes)", () => {
  test("lista ativos e inativos, com botão certo em cada linha", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ solicitantes: [{ name: "Fulano Ativo", ativo: 1, created_at: Date.now() }, { name: "Ciclana Inativa", ativo: 0, created_at: Date.now() }] }),
      })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.getByText("Fulano Ativo")).toBeVisible()
    await expect(page.locator("tr", { hasText: "Fulano Ativo" }).getByRole("button", { name: "Desativar" })).toBeVisible()
    await expect(page.locator("tr", { hasText: "Ciclana Inativa" }).getByRole("button", { name: "Reativar" })).toBeVisible()
  })

  test("presença: mostra online, aba inativa e offline, e o filtro 'só online' esconde o offline", async ({ page }) => {
    await mockAdminRoutes(page)
    const agora = Date.now()
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ solicitantes: [
          { name: "Ana Online", ativo: 1, created_at: agora },
          { name: "Beto Segundo Plano", ativo: 1, created_at: agora },
          { name: "Carla Offline", ativo: 1, created_at: agora },
          { name: "Davi Nunca Entrou", ativo: 1, created_at: agora },
        ] }),
      })
    })
    await page.route("**/admin/presenca", (route) => route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ agora, janelaMs: 180000, presenca: [
        { name: "Ana Online", last_seen: agora - 20000, visivel: 1 },
        { name: "Beto Segundo Plano", last_seen: agora - 90000, visivel: 0 },
        { name: "Carla Offline", last_seen: agora - 20 * 60000, visivel: 1 },
      ] }),
    }))
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.locator("tr", { hasText: "Ana Online" }).getByText("Online", { exact: true })).toBeVisible()
    await expect(page.locator("tr", { hasText: "Beto Segundo Plano" }).getByText("Aba aberta (inativa)")).toBeVisible()
    await expect(page.locator("tr", { hasText: "Carla Offline" }).getByText("Offline · visto há 20 min")).toBeVisible()
    await expect(page.locator("tr", { hasText: "Davi Nunca Entrou" }).getByText("Offline · sem registro")).toBeVisible()
    await page.getByLabel(/Mostrar só online/).check()
    await expect(page.getByText("Ana Online")).toBeVisible()
    await expect(page.getByText("Beto Segundo Plano")).toBeVisible()
    await expect(page.getByText("Carla Offline")).toHaveCount(0)
    await expect(page.getByText("Davi Nunca Entrou")).toHaveCount(0)
  })

  test("presença: quem fechou todas as abas fica offline com 'visto há'; se a presença falhar mostra traço e desabilita o filtro", async ({ page }) => {
    await mockAdminRoutes(page)
    const agora = Date.now()
    await page.route("**/admin/solicitantes", (route) => route.request().method() !== "GET" ? route.fallback() : route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ solicitantes: [{ name: "Edu Saiu", ativo: 1, created_at: agora }] }),
    }))
    await page.route("**/admin/presenca", (route) => route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ agora, janelaMs: 180000, presenca: [{ name: "Edu Saiu", last_seen: agora - 5 * 60000, visivel: 0, saiu: 1 }] }),
    }))
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.locator("tr", { hasText: "Edu Saiu" }).getByText("Offline · visto há 5 min")).toBeVisible()
  })

  test("presença indisponível (erro do servidor) mostra traço e desabilita o filtro 'só online'", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => route.request().method() !== "GET" ? route.fallback() : route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ solicitantes: [{ name: "Fabi Sem Dados", ativo: 1, created_at: Date.now() }] }),
    }))
    await page.route("**/admin/presenca", (route) => route.fulfill({ status: 500, contentType: "application/json", body: "{}" }))
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.locator("tr", { hasText: "Fabi Sem Dados" }).getByText("—", { exact: true })).toBeVisible()
    await expect(page.getByLabel(/Mostrar só online/)).toBeDisabled()
  })

  test("adicionar solicitante novo chama POST com o nome certo", async ({ page }) => {
    await mockAdminRoutes(page)
    let posted: Record<string, unknown> | null = null
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: '{"solicitantes":[]}' })
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByPlaceholder("Nome completo").fill("Novo Colaborador")
    await page.getByRole("button", { name: "Adicionar" }).click()
    await expect.poll(() => posted).toEqual({ name: "Novo Colaborador" })
  })

  test("nome vazio mostra erro sem chamar o servidor", async ({ page }) => {
    await mockAdminRoutes(page)
    let called = false
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() === "GET") return route.fulfill({ status: 200, contentType: "application/json", body: '{"solicitantes":[]}' })
      called = true
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByRole("button", { name: "Adicionar" }).click()
    await expect(page.getByText("Digite um nome.")).toBeVisible()
    expect(called).toBe(false)
  })

  test("desativar chama a rota certa com ativo:false", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Fulano Ativo", ativo: 1, created_at: Date.now() }] }) })
    })
    let posted: Record<string, unknown> | null = null
    await page.route(/\/admin\/solicitantes\/[^/]+\/ativo/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByRole("button", { name: "Desativar" }).click()
    await expect.poll(() => posted).toEqual({ ativo: false })
  })

  // Login por e-mail (2026-09-16, pedido da diretoria) — a tela ganhou edição de
  // e-mail inline, status de cadastro (cruzando GET /admin/users) e "Resetar senha".
  test("conta travada pela passagem aparece como bloqueada, não como quem já acessou", async ({ page }) => {
    await mockAdminRoutes(page)
    const json = (body: unknown) => ({ status: 200, contentType: "application/json", headers: { "access-control-allow-origin": "*" }, body: JSON.stringify(body) })
    await page.route("**/admin/solicitantes", (route) =>
      route.request().method() === "GET" ? route.fulfill(json({ solicitantes: [{ name: "Conta Travada", ativo: 1, created_at: 1 }] })) : route.fallback(),
    )
    await page.route("**/admin/users", (route) =>
      route.request().method() === "GET" ? route.fulfill(json({ total: 1, users: [{ name: "Conta Travada", createdAt: 1, lastLoginAt: null, bloqueado: true }] })) : route.fallback(),
    )
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    const linha = page.locator("tr", { hasText: "Conta Travada" })
    await expect(linha.getByText("Bloqueado: resetar senha")).toBeVisible()
    await expect(linha.getByText("Já acessou")).toHaveCount(0)
  })

  test("mostra status 'Já acessou' pra quem tem senha, 'Aguardando 1º acesso' pra quem não tem", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ solicitantes: [
          { name: "Já Registrou", email: "ja.registrou@institutosaovicente.com.br", ativo: 1, created_at: Date.now() },
          { name: "Nunca Entrou", email: null, ativo: 1, created_at: Date.now() },
        ] }),
      })
    })
    await page.route("**/admin/users", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ total: 1, users: [{ name: "Já Registrou", createdAt: Date.now(), lastLoginAt: Date.now() }] }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.locator("tr", { hasText: "Já Registrou" }).getByText("Já acessou")).toBeVisible()
    await expect(page.locator("tr", { hasText: "Nunca Entrou" }).getByText("Aguardando 1º acesso")).toBeVisible()
    // Só quem já registrou ganha o botão de resetar senha.
    await expect(page.locator("tr", { hasText: "Já Registrou" }).getByRole("button", { name: "Resetar senha" })).toBeVisible()
    await expect(page.locator("tr", { hasText: "Nunca Entrou" }).getByRole("button", { name: "Resetar senha" })).not.toBeVisible()
  })

  test("quem já acessou fica no topo e o filtro mostra só eles", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({
        status: 200, contentType: "application/json",
        body: JSON.stringify({ solicitantes: [
          { name: "Ana Sem Acesso", email: null, ativo: 1, created_at: Date.now() },
          { name: "Bia Sem Acesso", email: null, ativo: 1, created_at: Date.now() },
          { name: "Caio Com Acesso", email: null, ativo: 1, created_at: Date.now() },
        ] }),
      })
    })
    await page.route("**/admin/users", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ total: 1, users: [{ name: "Caio Com Acesso", createdAt: Date.now(), lastLoginAt: Date.now() }] }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.locator("tbody tr").first()).toContainText("Caio Com Acesso")
    await page.getByLabel(/Mostrar só quem já acessou/).check()
    await expect(page.locator("tbody tr")).toHaveCount(1)
    await expect(page.getByText("Ana Sem Acesso")).toHaveCount(0)
  })

  test("excluir: confirma, e se a pessoa tem chamados pergunta de novo e reenvia com apagarChamados", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Conta Teste", email: null, ativo: 1, created_at: Date.now() }] }) })
    })
    const corpos: unknown[] = []
    await page.route(/\/admin\/solicitantes\/[^/]+\/excluir/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      const body = route.request().postDataJSON() ?? {}
      corpos.push(body)
      if (!body.apagarChamados) return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ error: "tem 3 chamado(s)", chamados: 3 }) })
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ok: true, chamadosApagados: 3 }) })
    })
    const dialogs: string[] = []
    page.on("dialog", (d) => { dialogs.push(d.message()); void d.accept() })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByRole("button", { name: "Excluir Conta Teste" }).click()
    await expect.poll(() => corpos.length).toBe(2)
    expect(corpos).toEqual([{}, { apagarChamados: true }])
    expect(dialogs[1]).toContain("3 chamado(s)")
    await expect(page.getByText(/foi excluído junto com 3 chamado/)).toBeVisible()
  })

  test("excluir: cancelar a confirmação não chama o servidor", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Conta Teste", email: null, ativo: 1, created_at: Date.now() }] }) })
    })
    let chamou = false
    await page.route(/\/admin\/solicitantes\/[^/]+\/excluir/, (route) => { chamou = true; return route.fulfill({ status: 200, body: "{}" }) })
    page.on("dialog", (d) => { void d.dismiss() })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByRole("button", { name: "Excluir Conta Teste" }).click()
    await page.waitForTimeout(300)
    expect(chamou).toBe(false)
  })

  test("editar e-mail: clica, digita, salva, chama a rota certa", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Fulano Ativo", email: null, ativo: 1, created_at: Date.now() }] }) })
    })
    let posted: Record<string, unknown> | null = null
    await page.route(/\/admin\/solicitantes\/[^/]+\/email$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      posted = route.request().postDataJSON()
      return route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByRole("button", { name: "sem e-mail cadastrado" }).click()
    await page.locator("tr").getByPlaceholder("pessoa@institutosaovicente.com.br").fill("fulano@institutosaovicente.com.br")
    await page.getByRole("button", { name: "Salvar e-mail" }).click()
    await expect.poll(() => posted).toEqual({ email: "fulano@institutosaovicente.com.br" })
  })

  test("editar e-mail fora do domínio mostra o erro do servidor, sem fechar a edição", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Fulano Ativo", email: null, ativo: 1, created_at: Date.now() }] }) })
    })
    await page.route(/\/admin\/solicitantes\/[^/]+\/email$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: "e-mail precisa ser do domínio @institutosaovicente.com.br" }) })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await page.getByRole("button", { name: "sem e-mail cadastrado" }).click()
    await page.locator("tr").getByPlaceholder("pessoa@institutosaovicente.com.br").fill("fulano@gmail.com")
    await page.getByRole("button", { name: "Salvar e-mail" }).click()
    await expect(page.getByText(/precisa ser do domínio/)).toBeVisible()
    await expect(page.locator("tr").getByPlaceholder("pessoa@institutosaovicente.com.br")).toBeVisible() // continua editando
  })

  test("resetar senha: confirma, chama a rota certa, mostra feedback", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Já Registrou", email: "ja.registrou@institutosaovicente.com.br", ativo: 1, created_at: Date.now() }] }) })
    })
    await page.route("**/admin/users", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ total: 1, users: [{ name: "Já Registrou", createdAt: Date.now(), lastLoginAt: Date.now() }] }) })
    })
    let called = false
    await page.route(/\/admin\/users\/[^/]+\/reset-senha$/, (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      called = true
      return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    page.on("dialog", (d) => d.accept())
    await page.getByRole("button", { name: "Resetar senha" }).click()
    await expect.poll(() => called).toBe(true)
    await expect(page.getByText(/Senha de Já Registrou resetada/)).toBeVisible()
  })

  test("resetar senha: cancelar a confirmação não chama o servidor", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ solicitantes: [{ name: "Já Registrou", email: "ja.registrou@institutosaovicente.com.br", ativo: 1, created_at: Date.now() }] }) })
    })
    await page.route("**/admin/users", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ total: 1, users: [{ name: "Já Registrou", createdAt: Date.now(), lastLoginAt: Date.now() }] }) })
    })
    let called = false
    await page.route(/\/admin\/users\/[^/]+\/reset-senha$/, (route) => { called = true; return route.fulfill({ status: 200, contentType: "application/json", body: '{"ok":true}' }) })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    page.on("dialog", (d) => d.dismiss())
    await page.getByRole("button", { name: "Resetar senha" }).click()
    await page.waitForTimeout(300)
    expect(called).toBe(false)
  })

  // UX 2026-10-19: com ~48 pessoas (mais os externos) não havia como achar alguém na lista
  test("buscar por nome ou e-mail filtra a lista, sem diferenciar acento", async ({ page }) => {
    await mockAdminRoutes(page)
    await page.route("**/admin/solicitantes", (route) => {
      if (route.request().method() === "OPTIONS") return route.fallback()
      if (route.request().method() !== "GET") return route.fallback()
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          solicitantes: [
            { name: "João Lima", email: "joao@institutosaovicente.com.br", ativo: 1, created_at: Date.now(), origem: "interno" },
            { name: "Maria Souza", email: "maria.souza@institutosaovicente.com.br", ativo: 1, created_at: Date.now(), origem: "interno" },
          ],
        }),
      })
    })
    await gotoAdminLoggedIn(page)
    await abrirSecaoAdmin(page, "Usuários")
    await expect(page.getByText("João Lima")).toBeVisible()
    await page.getByPlaceholder("Buscar por nome ou e-mail").fill("joao")
    await expect(page.getByText("João Lima")).toBeVisible()
    await expect(page.getByText("Maria Souza")).toHaveCount(0)
    await page.getByPlaceholder("Buscar por nome ou e-mail").fill("souza@")
    await expect(page.getByText("Maria Souza")).toBeVisible()
    await page.getByPlaceholder("Buscar por nome ou e-mail").fill("zzzz")
    await expect(page.getByText("Nenhum solicitante com “zzzz”.")).toBeVisible()
  })
})
