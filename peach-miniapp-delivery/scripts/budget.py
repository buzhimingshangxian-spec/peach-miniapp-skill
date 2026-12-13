#!/usr/bin/env python3
"""Offline required-cost interval calculator. No network, purchase, or file writes.
Use annual intervals or explicit per-year rates. Null means unknown.
Usage: python3 scripts/budget.py assets/budget-example.json
"""
import json
import sys
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import Path


def money(value):
    if isinstance(value, bool) or not isinstance(value, (str, int, float, Decimal)):
        raise ValueError('金额必须为非负数字或数字字符串')
    try:
        n = Decimal(str(value))
    except InvalidOperation as e:
        raise ValueError('金额格式错误') from e
    if not n.is_finite() or n < 0:
        raise ValueError('金额必须为有限非负数')
    return n


def bounds(value):
    if value is None:
        return None
    if not isinstance(value, list) or len(value) != 2:
        raise ValueError('年度金额必须为 [下限, 上限] 或 null')
    lo, hi = map(money, value)
    if lo > hi:
        raise ValueError('年度金额下限不能大于上限')
    return lo, hi


def fmt(value):
    return format(value, 'f')


def annual(value):
    """A price applies to one unit for this year only. Never carry a rate forward."""
    if not isinstance(value, dict):
        return bounds(value), None
    unit = value.get('unit')
    if unit not in ('month', 'year'):
        raise ValueError('计价单位应为 month 或 year')
    eligible = value.get('eligible')
    if eligible is not None and not isinstance(eligible, bool):
        raise ValueError('eligible 应为布尔值或 null')
    price = value.get('price')
    price = None if price is None else money(price)
    free = value.get('free_months', 0 if unit == 'year' else None)
    if free is not None and (type(free) is not int or not 0 <= free <= 12):
        raise ValueError('免费月数应为 0 至 12 的整数或 null')
    if unit == 'year' and free:
        raise ValueError('年付不得自行按免费月数折减，请核实整年价格')
    if eligible is not True or price is None or free is None or value.get('evidence') == 'UNKNOWN':
        return None, None
    if free:
        if not value.get('free_from') or not value.get('free_until'):
            return None, None
        start, end = (date.fromisoformat(value[k]) for k in ('free_from', 'free_until'))
        if start.day != end.day or (end.year - start.year) * 12 + end.month - start.month != free:
            raise ValueError('免费期与完整计费月数不符，零散天数须另核计费规则')
    elif value.get('free_from') or value.get('free_until'):
        raise ValueError('免费期与零免费月数冲突')
    count = 12 - free if unit == 'month' else 1
    total = price * count
    return (total, total), {'unit': unit, 'price': fmt(price), 'quantity': count,
                            'free_months': free, 'subtotal': fmt(total)}


def summarize(data):
    if not isinstance(data, dict) or not isinstance(data.get('currency'), str) or not data['currency'].strip():
        raise ValueError('必须指定统一币种 currency')
    items = data.get('items')
    if not isinstance(items, list):
        raise ValueError('items 必须为列表')
    years = ['year1', 'year2']
    if any(isinstance(i, dict) and 'year3' in i for i in items):
        years.append('year3')
    names = set()
    for item in items:
        if not isinstance(item, dict) or not isinstance(item.get('name'), str) or not item['name'].strip():
            raise ValueError('每项必须有 name')
        if item['name'] in names:
            raise ValueError('存在重复项目名称，请核对是否重复计费')
        names.add(item['name'])
        if not isinstance(item.get('required'), bool):
            raise ValueError('每项必须明确 required: true 或 false')
        for year in ('year1', 'year2'):
            if year not in item:
                raise ValueError(f'每项必须明确 {year}，未知写 null')
    result = {'currency': data['currency'], 'note': '仅按输入计算，资格和实际报价需另行核实。估算不代表最终支出。'}
    for year in years:
        limit = data.get('budget_' + year)
        limit = None if limit is None else money(limit)
        lo = hi = Decimal(0)
        unknown, optional, unverified = [], [], []
        breakdown = {}
        for item in items:
            rate = item.get(year)
            pair, detail = annual(rate)
            if not item['required']:
                optional.append(item['name'])
                continue
            evidence = rate.get('evidence', item.get('evidence')) if isinstance(rate, dict) else item.get('evidence')
            if pair is None or evidence == 'UNKNOWN':
                unknown.append(item['name'])
            else:
                lo += pair[0]
                hi += pair[1]
                if detail:
                    breakdown[item['name']] = detail
                if evidence != 'VERIFIED_QUOTE':
                    unverified.append(item['name'])
        if limit is None:
            status = 'NO_LIMIT'
        elif lo > limit:
            status = 'LOWER_BOUND_OVER_LIMIT'
        elif unknown:
            status = 'INCOMPLETE'
        elif hi > limit:
            status = 'RANGE_MAY_EXCEED_LIMIT'
        elif unverified:
            status = 'ESTIMATED_WITHIN_LIMIT'
        else:
            status = 'INPUT_RANGE_WITHIN_LIMIT'
        result[year] = {'known_required_subtotal': [fmt(lo), fmt(hi)],
                        'required_total': None if unknown else [fmt(lo), fmt(hi)],
                        'unknown_required_items': unknown, 'unverified_required_items': unverified,
                        'optional_items_excluded': optional,
                        'budget': None if limit is None else fmt(limit), 'status': status}
        if breakdown:
            result[year]['rate_breakdown'] = breakdown
    if len(years) == 3:
        totals = [result[y]['required_total'] for y in years]
        result['three_year_required_total'] = None if None in totals else [
            fmt(sum(Decimal(t[i]) for t in totals)) for i in (0, 1)]
    return result


def main():
    if len(sys.argv) != 2:
        print('Usage: python3 budget.py input.json', file=sys.stderr)
        return 2
    try:
        data = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'), parse_float=Decimal)
        print(json.dumps(summarize(data), ensure_ascii=False, indent=2))
        return 0
    except (OSError, ValueError, InvalidOperation, TypeError, KeyError) as exc:
        print(f'输入无效: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
