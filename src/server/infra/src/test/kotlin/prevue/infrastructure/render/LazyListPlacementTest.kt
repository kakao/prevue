package prevue.infrastructure.render

import org.junit.jupiter.api.Assertions.assertEquals
import org.junit.jupiter.api.Assertions.assertTrue
import org.junit.jupiter.api.Test
import prevue.domain.model.ViewNode

class LazyListPlacementTest {
    private fun node(left: Int, top: Int, right: Int, bottom: Int, name: String = "Item") = ViewNode(name, "A.kt", 1, left, top, right, bottom)

    @Test fun `contentPadding 은 주축 시작으로 빼고 교차축은 아이템 노드에서 맞춘다`() {
        val raw = LazyListReflection.Raw(true, 25, 1080, 2220, -42, crossFills = false,
            cells = listOf(LazyListReflection.Cell(0, 0, 0, 0, 482, 326), LazyListReflection.Cell(1, 0, 514, 0, 482, 326)))
        val nodes = listOf(node(0, 180, 1080, 2400, "LazyVerticalGrid"), node(42, 222, 524, 548), node(556, 222, 1038, 548))
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(listOf(0, 180, 1080, 2400), listOf(list.left, list.top, list.right, list.bottom))
        assertEquals(listOf(42, 222, 524, 548), list.items[0].let { listOf(it.left, it.top, it.right, it.bottom) })
    }

    @Test fun `Modifier padding 으로 목록 노드가 뷰포트보다 커도 놓는다`() {
        val raw = LazyListReflection.Raw(true, 10, 968, 1968, 0, crossFills = true,
            cells = (0 until 3).map { LazyListReflection.Cell(it, it, 0, it * 300, 968, 300) })
        val nodes = listOf(node(0, 100, 1000, 2100, "LazyColumn")) + (0 until 3).map { node(16, 116 + it * 300, 984, 416 + it * 300) }
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(116, list.top)
        assertEquals(listOf(116, 416, 716), list.items.map { it.top })
    }

    @Test fun `크기가 같은 두 가로 목록은 제 아이템 노드를 따로 갖는다`() {
        fun row() = LazyListReflection.Raw(false, 10, 1000, 300, 0, crossFills = true, cells = (0 until 3).map { LazyListReflection.Cell(it, it, it * 300, 0, 300, 300) })
        val nodes = listOf(node(0, 0, 1000, 300, "LazyRow"), node(0, 400, 1000, 700, "LazyRow")) +
            (0 until 3).map { node(it * 300, 0, it * 300 + 300, 300) } + (0 until 3).map { node(it * 300, 400, it * 300 + 300, 700) }
        val lists = LazyListPlacement.placeAll(listOf(row(), row()), nodes).first
        assertEquals(2, lists.size)
        assertEquals(setOf(0, 400), lists.map { it.top }.toSet())
        assertTrue(lists.all { list -> list.items.all { it.top == list.top } })
    }

    @Test fun `첫 칸에 맞는 노드가 없어도 다른 칸으로 놓는다`() {
        val header = LazyListReflection.Cell(0, 0, 0, 0, 861, 138)
        val cards = (1..4).map { LazyListReflection.Cell(it, 1 + (it - 1) / 2, if (it % 2 == 1) 0 else 447, 170 + ((it - 1) / 2) * 410, 415, 378) }
        val raw = LazyListReflection.Raw(true, 26, 945, 1995, -42, crossFills = false, cells = listOf(header) + cards)
        val nodes = listOf(node(0, 0, 945, 1995, "LazyVerticalGrid"), node(42, 63, 903, 169, "Text")) +
            cards.map { node(42 + it.x, 42 + it.y, 42 + it.x + 415, 42 + it.y + 378, "DrinkCard") }
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(26, list.total)
        assertEquals(listOf(42, 42, 903, 180), list.items[0].let { listOf(it.left, it.top, it.right, it.bottom) })
        assertEquals(listOf(489, 212, 904, 590), list.items[2].let { listOf(it.left, it.top, it.right, it.bottom) })
    }

    @Test fun `첫 칸과 크기만 같은 엉뚱한 노드보다 아이템 노드가 많이 맞는 이동량을 고른다`() {
        val cells = listOf(LazyListReflection.Cell(0, 0, 0, 0, 1000, 138)) + (1..3).map { LazyListReflection.Cell(it, it, 0, 170 + (it - 1) * 310, 1000, 300) }
        val raw = LazyListReflection.Raw(true, 20, 1000, 1200, 0, crossFills = true, cells = cells)
        val nodes = listOf(node(0, 0, 1000, 138, "TopBar"), node(0, 200, 1000, 1400, "LazyColumn"), node(0, 221, 1000, 327, "Text")) +
            (1..3).map { node(0, 370 + (it - 1) * 310, 1000, 670 + (it - 1) * 310) }
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(listOf(200, 370, 680, 990), list.items.map { it.top })
    }

    @Test fun `아이템 루트마다 패딩이 있어도 그리드를 놓는다`() {
        val cells = (0 until 4).map { LazyListReflection.Cell(it, it / 2, (it % 2) * 510, (it / 2) * 420, 490, 400) }
        val raw = LazyListReflection.Raw(true, 30, 1000, 2000, 0, crossFills = false, cells = cells)
        val nodes = listOf(node(0, 100, 1000, 2100, "LazyVerticalGrid")) + cells.map { node(it.x + 21, 100 + it.y + 21, it.x + 469, 100 + it.y + 379, "Card") }
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(listOf(0, 100, 490, 500), list.items[0].let { listOf(it.left, it.top, it.right, it.bottom) })
        assertEquals(listOf(510, 520, 1000, 920), list.items[3].let { listOf(it.left, it.top, it.right, it.bottom) })
    }

    @Test fun `한쪽만 있는 아이템 패딩은 뷰포트 노드로 주축 위치를 정한다`() {
        val raw = LazyListReflection.Raw(true, 10, 1000, 1500, 0, crossFills = true,
            cells = (0 until 3).map { LazyListReflection.Cell(it, it, 0, it * 300, 1000, 300) })
        val nodes = listOf(node(0, 200, 1000, 1700, "LazyColumn")) + (0 until 3).map { node(0, 230 + it * 300, 1000, 500 + it * 300) }
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(listOf(200, 500, 800), list.items.map { it.top })
    }

    @Test fun `큰 칸 안에 든 노드 하나로는 목록을 놓지 않는다`() {
        val raw = LazyListReflection.Raw(true, 10, 1000, 900, 0, crossFills = true,
            cells = (0 until 3).map { LazyListReflection.Cell(it, it, 0, it * 300, 1000, 300) })
        assertTrue(LazyListPlacement.placeAll(listOf(raw), listOf(node(0, 0, 1000, 100, "TopBar"))).first.isEmpty())
    }

    @Test fun `패딩 아이템 안의 가로 목록은 바깥 목록이 아이템을 뺏지 않는다`() {
        val outer = LazyListReflection.Raw(true, 5, 1000, 2000, 0, crossFills = true, cells = listOf(LazyListReflection.Cell(0, 0, 0, 0, 1000, 400)))
        val inner = LazyListReflection.Raw(false, 9, 1000, 380, 0, crossFills = true,
            cells = (0 until 3).map { LazyListReflection.Cell(it, it, it * 300, 0, 300, 380) })
        val nodes = listOf(node(0, 0, 1000, 2000, "LazyColumn"), node(0, 10, 1000, 390, "Column")) +
            (0 until 3).map { node(it * 300, 40, it * 300 + 300, 360, "Chip") }
        val lists = LazyListPlacement.placeAll(listOf(outer, inner), nodes).first
        assertEquals(2, lists.size)
        assertEquals(listOf(0, 400), lists[0].items.single().let { listOf(it.top, it.bottom) })
        assertEquals(listOf(0, 300, 600), lists[1].items.map { it.left })
    }

    @Test fun `바깥 목록이 차지한 안쪽 목록 노드로도 안쪽 목록의 주축 위치를 정한다`() {
        val outer = LazyListReflection.Raw(true, 5, 1000, 2000, 0, crossFills = true, cells = listOf(LazyListReflection.Cell(0, 0, 0, 0, 1000, 300)))
        val inner = LazyListReflection.Raw(false, 9, 968, 300, 0, crossFills = true,
            cells = (0 until 3).map { LazyListReflection.Cell(it, it, it * 300, 0, 300, 300) })
        val nodes = listOf(node(0, 0, 1000, 2000, "LazyColumn"), node(16, 0, 984, 300, "LazyRow")) +
            (0 until 3).map { node(16 + it * 300, 0, 16 + it * 300 + 292, 300, "Chip") }
        val lists = LazyListPlacement.placeAll(listOf(outer, inner), nodes).first
        assertEquals(listOf(16, 316, 616), lists[1].items.map { it.left })
    }

    @Test fun `칸이 하나면 목록 노드 밖의 노드로는 놓지 않는다`() {
        val raw = LazyListReflection.Raw(true, 3, 1000, 1000, 0, crossFills = true, cells = listOf(LazyListReflection.Cell(0, 0, 0, 0, 1000, 400)))
        val nodes = listOf(node(0, 0, 1000, 350, "Hero"), node(0, 500, 1000, 1500, "LazyColumn"), node(0, 542, 1000, 858, "Card"))
        val list = LazyListPlacement.placeAll(listOf(raw), nodes).first.single()
        assertEquals(listOf(500, 900), list.items.single().let { listOf(it.top, it.bottom) })
    }

    @Test fun `맞는 아이템 노드가 없으면 놓지 않는다`() {
        val raw = LazyListReflection.Raw(true, 10, 500, 500, 0, crossFills = false, cells = listOf(LazyListReflection.Cell(0, 0, 0, 0, 123, 45)))
        assertTrue(LazyListPlacement.placeAll(listOf(raw), listOf(node(0, 0, 500, 500))).first.isEmpty())
    }

    @Test fun `뒤 화면과 칸 자리가 같은 팝업의 목록도 제 창의 노드에 놓는다`() {
        fun raw(window: Int) = LazyListReflection.Raw(true, 10, 1000, 900, 0, crossFills = true,
            cells = (0 until 3).map { LazyListReflection.Cell(it, it, 0, it * 300, 1000, 300) }, LazyListReflection.Handle(id = window, window = window))
        val nodes = (0..1).flatMap { window -> (0 until 3).map { node(0, it * 300, 1000, it * 300 + 300).copy(window = window) } }
        val (lists, states) = LazyListPlacement.placeAll(listOf(raw(0), raw(1)), nodes)
        assertEquals(listOf(0, 1), lists.map { it.window })
        assertEquals(listOf(0, 1), states.map { it.window })
        assertEquals(listOf(0 to 0, 0 to 0), states.map { it.origin })
    }

    @Test fun `트리에 항목이 없는 팝업의 목록은 제 레이아웃의 모서리로 놓는다`() {
        fun raw(vertical: Boolean) = LazyListReflection.Raw(vertical, 10, 500, 600, -40, crossFills = true,
            cells = listOf(LazyListReflection.Cell(3, 3, 0, 0, 500, 100)), LazyListReflection.Handle(window = 1, popupCorner = 130 to 260))
        val (lists, states) = LazyListPlacement.placeAll(listOf(raw(vertical = true), raw(vertical = false)), emptyList())
        assertTrue(lists.isEmpty())
        assertEquals(listOf(130 to 300, 170 to 260), states.map { it.origin })
    }
}
