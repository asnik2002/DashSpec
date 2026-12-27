# Аудит памяти
Baseline Gantt создавал два массива пар на интервал (глобально и product); кандидат агрегирует дельты по уникальным timestamps. Для дневных пятиминутных интервалов обычно ≤289 временных точек + границы выделения на продукт. Это алгоритмически сокращает объём временных объектов, но не является измерением peak heap.
- Selection cache хранит один snapshot и результат; clear на смене диапазона multi/dispose/clear selection. Модели неизменяемые в рамках рендера; смена snapshot инвалидирует cache.
- Отдельные DOM selection spans больше не создаются, псевдоэлемент не является DOM-узлом.
- Gantt model cache ограничен 4 записями / 1.5M интервалов: активные prepared/multi, worker packed data и внешние snapshots вне лимита. При multi снимается ссылка на ранее отрисованный grid. Heap snapshots NOT RUN.
- Worker terminate на superseded request, detach observer и pagehide уже существует. Риск повторной упаковки при быстром переключении и глобального observer; отсутствие утечек не доказано.
- appendPackedGantt копирует все массивы, не считается O(delta). Бюджет raw typed arrays: 21 byte/interval без dictionary и моделей.
- В paired Node benchmark RSS после обеих версий: 89.6/244.7/1238.3 MiB (10k/100k/1M); не раздельный пик и не сравнение memory savings. 5M/10M full-day paired selection NOT RUN: 1M требует >1 GiB, 5M может исчерпать доступную память.
- Следующая приёмка: браузерный allocation profile, принудительный GC только в dev harness, 100 циклов открытия/закрытия, rapid date+generation, проверка retained detached DOM и worker count после idle; считать peak JS heap и RSS отдельно. Цель -25% peak / отсутствие устойчивого роста NOT RUN.
