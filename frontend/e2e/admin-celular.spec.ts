import { test, expect } from "./helpers/fixtures"
import { mockAdminRoutes, gotoAdminLoggedIn } from "./helpers/fixtures"
import { makeTask } from "./helpers/mock-data"

// Redesign do celular, etapa 2: barra de navegação embaixo e chamado em tela cheia.
const tarefas = () => [
  makeTask({ id: "a1", name: "Impressora parada", description: "Não imprime nada desde cedo.", text_content: "Não imprime nada desde cedo.", status: { status: "aberto" }, priority: { priority: "urgent" }, solicitante: "Ana Lima" }),
  makeTask({ id: "b1", name: "Instalar programa", status: { status: "em atendimento" }, solicitante: "Beto Souza" }),
]

test.describe("Painel no celular — barra e tela do chamado", () => {
  test.beforeEach(async ({ page, isMobile }) => {
    test.skip(!isMobile, "só existe no celular")
    await mockAdminRoutes(page, { tasks: tarefas() })
    await gotoAdminLoggedIn(page, undefined, false, "fila")
  })

  test("a barra troca de área e o menu lateral não aparece", async ({ page }) => {
    const barra = page.getByRole("navigation", { name: "Navegação principal" })
    await expect(page.locator('[data-slot="sidebar-trigger"]')).toBeHidden()
    await expect(barra.getByRole("button", { name: "Chamados" })).toHaveAttribute("aria-current", "page")
    await barra.getByRole("button", { name: "Painel" }).click()
    await expect(page.getByRole("heading", { name: "Dashboard", level: 1 })).toBeVisible()

    await barra.getByRole("button", { name: /^Mais/ }).click()
    const mais = page.getByRole("dialog", { name: "Mais" })
    await mais.getByRole("button", { name: "Inventário" }).click()
    await expect(mais).toHaveCount(0)
    await expect(page.getByRole("heading", { name: "Inventário", level: 1 })).toBeVisible()
  })

  test("Painel e depois Chamados leva à lista, não à tela inicial", async ({ page }) => {
    await page.evaluate(() => sessionStorage.removeItem("admin_inicio_visto"))
    const barra = page.getByRole("navigation", { name: "Navegação principal" })
    await barra.getByRole("button", { name: "Painel" }).click()
    await barra.getByRole("button", { name: "Chamados" }).click()
    await expect(page.locator('[data-task-id="a1"]')).toBeVisible()
  })

  test("o voltar do aparelho fecha o Mais sem sair do painel", async ({ page }) => {
    await page.getByRole("navigation", { name: "Navegação principal" }).getByRole("button", { name: /^Mais/ }).click()
    await expect(page.getByRole("dialog", { name: "Mais" })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole("dialog", { name: "Mais" })).toHaveCount(0)
    await expect(page).toHaveURL(/admin\.html/)
  })

  test("tocar no chamado abre a tela cheia; o voltar fecha", async ({ page }) => {
    await page.locator('[data-task-id="a1"]').click()
    const tela = page.getByRole("dialog", { name: "Impressora parada" })
    await expect(tela).toContainText("Não imprime nada desde cedo.")
    await expect(tela).toContainText("Ana Lima")
    await expect(tela.getByRole("button", { name: "Aceitar" })).toBeInViewport()
    await page.goBack()
    await expect(tela).toHaveCount(0)
    await expect(page).toHaveURL(/admin\.html/)
    await expect(page.locator('[data-task-id="a1"]')).toBeVisible()
  })

  test("Aceitar na tela volta para a lista com o Desfazer ao alcance", async ({ page }) => {
    await page.locator('[data-task-id="a1"]').click()
    const tela = page.getByRole("dialog", { name: "Impressora parada" })
    await tela.getByRole("button", { name: "Aceitar" }).click()
    await expect(tela).toHaveCount(0)
    await page.getByRole("button", { name: /Desfazer/ }).click()
    await expect(page.locator('[data-task-id="a1"]').getByRole("button", { name: /^Aceitar:/ })).toBeVisible()
  })

  test("o voltar fecha um nível de cada vez: Gerenciar, chamado, lista", async ({ page }) => {
    await page.locator('[data-task-id="b1"]').click()
    await page.getByRole("dialog", { name: "Instalar programa" }).getByRole("button", { name: "Gerenciar" }).click()
    const modal = page.getByRole("dialog")
    await expect(modal.getByRole("button", { name: "Salvar" })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole("button", { name: "Salvar" })).toHaveCount(0)
    await expect(page.getByRole("dialog", { name: "Instalar programa" })).toBeVisible()
    await page.goBack()
    await expect(modal).toHaveCount(0)
    await expect(page).toHaveURL(/admin\.html/)
    await expect(page.locator('[data-task-id="b1"]')).toBeVisible()
  })

  test("cancelar o Encerrar e o Gerenciar volta para o chamado", async ({ page }) => {
    await page.locator('[data-task-id="b1"]').click()
    const tela = page.getByRole("dialog", { name: "Instalar programa" })
    await tela.getByRole("button", { name: "Gerenciar" }).click()
    await page.getByRole("button", { name: "Cancelar" }).click()
    await expect(tela).toBeVisible()
    await tela.getByRole("button", { name: "Encerrar" }).click()
    await page.getByRole("button", { name: "Cancelar" }).click()
    await expect(tela).toBeVisible()
    await page.goBack()
    await expect(page.getByRole("dialog")).toHaveCount(0)
    await expect(page).toHaveURL(/admin\.html/)
  })

  test("Encerrar na tela pede a solução", async ({ page }) => {
    await page.locator('[data-task-id="b1"]').click()
    await page.getByRole("dialog", { name: "Instalar programa" }).getByRole("button", { name: "Encerrar" }).click()
    await expect(page.getByRole("button", { name: "Cancelar" })).toBeVisible()
    await page.goBack()
    await expect(page.getByRole("button", { name: "Cancelar" })).toHaveCount(0)
    await page.goBack()
    await expect(page.getByRole("dialog")).toHaveCount(0)
  })
})
